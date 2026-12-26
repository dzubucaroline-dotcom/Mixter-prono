require("dotenv").config();
const express = require("express");
const helmet = require("helmet");
const session = require("express-session");
const rateLimit = require("express-rate-limit");
const bcrypt = require("bcryptjs");
const Database = require("better-sqlite3");
const OpenAI = require("openai");
const Anthropic = require("@anthropic-ai/sdk");
const { GoogleGenerativeAI } = require("@google/generative-ai");

const app = express();
const db = new Database(process.env.DB_PATH || "mixter-prono.sqlite");
db.pragma("journal_mode = WAL");
db.exec(`
CREATE TABLE IF NOT EXISTS users (
 id INTEGER PRIMARY KEY AUTOINCREMENT,
 email TEXT UNIQUE NOT NULL,
 password_hash TEXT NOT NULL,
 role TEXT NOT NULL DEFAULT 'user',
 created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE TABLE IF NOT EXISTS submitted_matches (
 id INTEGER PRIMARY KEY AUTOINCREMENT,
 user_id INTEGER,
 home_team TEXT NOT NULL,
 away_team TEXT NOT NULL,
 competition TEXT NOT NULL,
 status TEXT NOT NULL DEFAULT 'pending',
 created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
 FOREIGN KEY(user_id) REFERENCES users(id)
);
CREATE TABLE IF NOT EXISTS predictions (
 id INTEGER PRIMARY KEY AUTOINCREMENT,
 fixture_id TEXT,
 home_team TEXT NOT NULL,
 away_team TEXT NOT NULL,
 competition TEXT,
 gpt_analysis TEXT,
 claude_analysis TEXT,
 gemini_analysis TEXT,
 grok_verdict TEXT,
 status TEXT NOT NULL DEFAULT 'draft',
 created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);
`);

app.use(helmet({ contentSecurityPolicy: false }));
app.use(express.json({ limit: "100kb" }));
app.use(express.static("public"));
app.use(session({
  name: "mixter.sid",
  secret: process.env.SESSION_SECRET || "development-only-change-this-secret",
  resave: false, saveUninitialized: false,
  cookie: { httpOnly: true, sameSite: "lax", secure: process.env.NODE_ENV === "production", maxAge: 1000*60*60*8 }
}));
const limiter = rateLimit({ windowMs: 15*60*1000, limit: 100, standardHeaders: true, legacyHeaders: false });
app.use("/api/", limiter);

function requireAuth(req,res,next){ if(!req.session.user) return res.status(401).json({error:"Connexion requise."}); next(); }
function requireAdmin(req,res,next){ if(!req.session.user || req.session.user.role!=="admin") return res.status(403).json({error:"Accès administrateur refusé."}); next(); }

app.post("/api/submit-match",(req,res)=>{
  const home=String(req.body.home||"").trim(), away=String(req.body.away||"").trim(), competition=String(req.body.competition||"").trim();
  if(!home || !away || !competition || home.length>80 || away.length>80) return res.status(400).json({error:"Informations du match incomplètes."});
  const info=db.prepare("INSERT INTO submitted_matches(user_id,home_team,away_team,competition) VALUES(NULL,?,?,?)").run(home,away,competition);
  res.json({ok:true,id:info.lastInsertRowid,message:"Match reçu. Il doit être vérifié avant toute analyse."});
});
app.get("/api/admin/summary",requireAdmin,(req,res)=>{
  res.json({
    users:db.prepare("SELECT COUNT(*) n FROM users").get().n,
    submittedMatches:db.prepare("SELECT COUNT(*) n FROM submitted_matches").get().n,
    predictions:db.prepare("SELECT COUNT(*) n FROM predictions").get().n
  });
});

// Les clés restent exclusivement sur le serveur. Chaque fournisseur peut être activé séparément.
async function askGPT(prompt){
 if(!process.env.OPENAI_API_KEY) throw new Error("Clé OpenAI non configurée");
 const client=new OpenAI({apiKey:process.env.OPENAI_API_KEY});
 const r=await client.chat.completions.create({model:process.env.OPENAI_MODEL||"gpt-4.1-mini",messages:[{role:"system",content:"Tu es analyste statistique football. N'invente aucune donnée. Signale les informations manquantes et l'incertitude."},{role:"user",content:prompt}],temperature:0.2});
 return r.choices[0].message.content;
}
async function askClaude(prompt){
 if(!process.env.ANTHROPIC_API_KEY) throw new Error("Clé Anthropic non configurée");
 const client=new Anthropic({apiKey:process.env.ANTHROPIC_API_KEY});
 const r=await client.messages.create({model:process.env.ANTHROPIC_MODEL||"claude-3-5-haiku-latest",max_tokens:700,temperature:0.2,system:"Tu es analyste tactique football. N'invente aucune donnée; indique les limites.",messages:[{role:"user",content:prompt}]});
 return r.content.map(x=>x.text||"").join("\n");
}
async function askGemini(prompt){
 if(!process.env.GEMINI_API_KEY) throw new Error("Clé Gemini non configurée");
 const genAI=new GoogleGenerativeAI(process.env.GEMINI_API_KEY);
 const model=genAI.getGenerativeModel({model:process.env.GEMINI_MODEL||"gemini-2.0-flash",systemInstruction:"Tu vérifies les informations football disponibles dans le contexte fourni. N'invente ni actualité ni composition."});
 const r=await model.generateContent(prompt); return r.response.text();
}
async function askGrok(prompt){
 if(!process.env.XAI_API_KEY) throw new Error("Clé xAI non configurée");
 const client=new OpenAI({apiKey:process.env.XAI_API_KEY,baseURL:"https://api.x.ai/v1"});
 const r=await client.chat.completions.create({model:process.env.XAI_MODEL||"grok-2-latest",messages:[{role:"system",content:"Tu es arbitre indépendant. Compare les analyses fournies, détecte contradictions et risques. Tu peux conclure qu'aucun pari n'est conseillé."},{role:"user",content:prompt}],temperature:0.1});
 return r.choices[0].message.content;
}
app.get("/api/integrations/status",requireAdmin,(req,res)=>{
 res.json({openai:!!process.env.OPENAI_API_KEY,anthropic:!!process.env.ANTHROPIC_API_KEY,gemini:!!process.env.GEMINI_API_KEY,xai:!!process.env.XAI_API_KEY,sports:!!process.env.SPORTS_API_KEY});
});
app.post("/api/admin/test-ai",requireAdmin,async(req,res)=>{
 const prompt=String(req.body.prompt||"Fais une analyse de démonstration et indique les données nécessaires.").slice(0,4000);
 const results={};
 for(const [name,fn] of [["GPT",askGPT],["Claude",askClaude],["Gemini",askGemini]]){
  try{results[name]=await fn(prompt)}catch(e){results[name]="Non disponible : "+e.message}
 }
 try{results.Grok=await askGrok("Voici les analyses précédentes :\n"+JSON.stringify(results)+"\nFais l'arbitrage prudent.")}catch(e){results.Grok="Non disponible : "+e.message}
 res.json({results,warning:"Test technique uniquement : aucune prédiction ne doit être présentée comme garantie."});
});
app.get("/api/fixtures",async(req,res)=>{
 if(!process.env.SPORTS_API_KEY) return res.status(503).json({error:"La source de données sportives n'est pas configurée."});
 try{
  const date=String(req.query.date||new Date().toISOString().slice(0,10));
  const r=await fetch(`${process.env.SPORTS_API_BASE||"https://v3.football.api-sports.io"}/fixtures?date=${encodeURIComponent(date)}`,{headers:{"x-apisports-key":process.env.SPORTS_API_KEY}});
  if(!r.ok) throw new Error("Réponse du fournisseur sportif : "+r.status);
  const data=await r.json(); res.json(data);
 }catch(e){res.status(502).json({error:"Impossible de récupérer les matchs.",detail:e.message});}
});
app.get("/api/health",(req,res)=>res.json({ok:true,service:"MIXTER PRONO",mode:"starter"}));

const port=process.env.PORT||3000;
app.listen(port,()=>console.log(`MIXTER PRONO disponible sur http://localhost:${port}`));
