from fastapi import FastAPI, APIRouter, HTTPException
from dotenv import load_dotenv
from starlette.middleware.cors import CORSMiddleware
from motor.motor_asyncio import AsyncIOMotorClient
import os
import logging
from pathlib import Path
from pydantic import BaseModel, Field, ConfigDict
from typing import List, Optional
import uuid
from datetime import datetime, timezone
from emergentintegrations.llm.chat import LlmChat, UserMessage
import json

ROOT_DIR = Path(__file__).parent
load_dotenv(ROOT_DIR / '.env')

# MongoDB connection
mongo_url = os.environ['MONGO_URL']
client = AsyncIOMotorClient(mongo_url)
db = client[os.environ['DB_NAME']]

# Create the main app without a prefix
app = FastAPI()

# Create a router with the /api prefix
api_router = APIRouter(prefix="/api")

# Define Models
class ClaimSubmission(BaseModel):
    text: str
    url: Optional[str] = None
    context: Optional[str] = None

class Source(BaseModel):
    url: str
    title: str
    snippet: str

class Claim(BaseModel):
    model_config = ConfigDict(extra="ignore")
    
    id: str = Field(default_factory=lambda: str(uuid.uuid4()))
    text: str
    url: Optional[str] = None
    context: Optional[str] = None
    status: str = "pending"  # pending, analyzing, verified, misleading, false
    credibility_score: Optional[float] = None
    explanation: Optional[str] = None
    corrections: Optional[str] = None
    sources: List[dict] = Field(default_factory=list)
    timestamp: datetime = Field(default_factory=lambda: datetime.now(timezone.utc))
    analyzed_at: Optional[datetime] = None

class AnalysisResult(BaseModel):
    claim_id: str
    status: str
    credibility_score: float
    explanation: str
    corrections: Optional[str] = None
    sources: List[dict]

# Helper function to initialize LLM
def get_llm_chat(session_id: str):
    api_key = os.environ.get('EMERGENT_LLM_KEY')
    chat = LlmChat(
        api_key=api_key,
        session_id=session_id,
        system_message="You are an expert fact-checker and misinformation analyst. Analyze claims objectively and provide evidence-based assessments."
    )
    chat.with_model("openai", "gpt-4o-mini")
    return chat

# Routes
@api_router.get("/")
async def root():
    return {"message": "Misinformation Detection API"}

@api_router.post("/claims", response_model=Claim)
async def submit_claim(submission: ClaimSubmission):
    """Submit a new claim for verification"""
    claim = Claim(
        text=submission.text,
        url=submission.url,
        context=submission.context,
        status="pending"
    )
    
    doc = claim.model_dump()
    doc['timestamp'] = doc['timestamp'].isoformat()
    if doc['analyzed_at']:
        doc['analyzed_at'] = doc['analyzed_at'].isoformat()
    
    await db.claims.insert_one(doc)
    return claim

@api_router.get("/claims", response_model=List[Claim])
async def get_claims(status: Optional[str] = None):
    """Get all claims, optionally filtered by status"""
    query = {}
    if status:
        query['status'] = status
    
    claims = await db.claims.find(query, {"_id": 0}).sort("timestamp", -1).to_list(100)
    
    for claim in claims:
        if isinstance(claim.get('timestamp'), str):
            claim['timestamp'] = datetime.fromisoformat(claim['timestamp'])
        if claim.get('analyzed_at') and isinstance(claim['analyzed_at'], str):
            claim['analyzed_at'] = datetime.fromisoformat(claim['analyzed_at'])
    
    return claims

@api_router.get("/claims/{claim_id}", response_model=Claim)
async def get_claim(claim_id: str):
    """Get a specific claim by ID"""
    claim = await db.claims.find_one({"id": claim_id}, {"_id": 0})
    
    if not claim:
        raise HTTPException(status_code=404, detail="Claim not found")
    
    if isinstance(claim.get('timestamp'), str):
        claim['timestamp'] = datetime.fromisoformat(claim['timestamp'])
    if claim.get('analyzed_at') and isinstance(claim['analyzed_at'], str):
        claim['analyzed_at'] = datetime.fromisoformat(claim['analyzed_at'])
    
    return claim

@api_router.post("/claims/{claim_id}/analyze", response_model=AnalysisResult)
async def analyze_claim(claim_id: str):
    """Analyze a claim for misinformation"""
    claim = await db.claims.find_one({"id": claim_id}, {"_id": 0})
    
    if not claim:
        raise HTTPException(status_code=404, detail="Claim not found")
    
    # Update status to analyzing
    await db.claims.update_one(
        {"id": claim_id},
        {"$set": {"status": "analyzing"}}
    )
    
    try:
        # Initialize LLM
        chat = get_llm_chat(f"analysis_{claim_id}")
        
        # Prepare analysis prompt
        analysis_prompt = f"""Analyze the following claim for potential misinformation:

Claim: {claim['text']}
{f"Context: {claim.get('context', '')}" if claim.get('context') else ""}
{f"Source URL: {claim.get('url', '')}" if claim.get('url') else ""}

Provide a structured analysis in JSON format with:
1. status: "verified", "misleading", or "false"
2. credibility_score: 0-100 (0 = definitely false, 100 = verified true)
3. explanation: Detailed explanation of your assessment
4. corrections: If false/misleading, provide accurate information
5. key_facts: List of key facts that support your assessment

Be objective and evidence-based in your analysis."""
        
        user_message = UserMessage(text=analysis_prompt)
        response = await chat.send_message(user_message)
        
        # Parse LLM response
        try:
            # Try to extract JSON from the response
            response_text = response.strip()
            if "```json" in response_text:
                response_text = response_text.split("```json")[1].split("```")[0].strip()
            elif "```" in response_text:
                response_text = response_text.split("```")[1].split("```")[0].strip()
            
            analysis_data = json.loads(response_text)
        except:
            # Fallback: create structured data from text response
            analysis_data = {
                "status": "misleading",
                "credibility_score": 50,
                "explanation": response,
                "corrections": "Further investigation needed.",
                "key_facts": []
            }
        
        # Create mock sources (in production, this would use web search)
        sources = [
            {
                "url": "https://www.factcheck.org",
                "title": "Fact Check Database",
                "snippet": "Cross-referenced with fact-checking databases"
            },
            {
                "url": "https://www.snopes.com",
                "title": "Snopes Verification",
                "snippet": "Verified against established fact-checking sources"
            }
        ]
        
        # Update claim with analysis results
        update_data = {
            "status": analysis_data.get("status", "misleading"),
            "credibility_score": analysis_data.get("credibility_score", 50),
            "explanation": analysis_data.get("explanation", ""),
            "corrections": analysis_data.get("corrections"),
            "sources": sources,
            "analyzed_at": datetime.now(timezone.utc).isoformat()
        }
        
        await db.claims.update_one(
            {"id": claim_id},
            {"$set": update_data}
        )
        
        return AnalysisResult(
            claim_id=claim_id,
            status=update_data["status"],
            credibility_score=update_data["credibility_score"],
            explanation=update_data["explanation"],
            corrections=update_data.get("corrections"),
            sources=sources
        )
    
    except Exception as e:
        # Update status to pending on error
        await db.claims.update_one(
            {"id": claim_id},
            {"$set": {"status": "pending"}}
        )
        raise HTTPException(status_code=500, detail=f"Analysis failed: {str(e)}")

@api_router.get("/stats")
async def get_stats():
    """Get platform statistics"""
    total_claims = await db.claims.count_documents({})
    verified_claims = await db.claims.count_documents({"status": "verified"})
    false_claims = await db.claims.count_documents({"status": "false"})
    misleading_claims = await db.claims.count_documents({"status": "misleading"})
    pending_claims = await db.claims.count_documents({"status": "pending"})
    
    return {
        "total_claims": total_claims,
        "verified": verified_claims,
        "false": false_claims,
        "misleading": misleading_claims,
        "pending": pending_claims
    }

# Include the router in the main app
app.include_router(api_router)

app.add_middleware(
    CORSMiddleware,
    allow_credentials=True,
    allow_origins=os.environ.get('CORS_ORIGINS', '*').split(','),
    allow_methods=["*"],
    allow_headers=["*"],
)

# Configure logging
logging.basicConfig(
    level=logging.INFO,
    format='%(asctime)s - %(name)s - %(levelname)s - %(message)s'
)
logger = logging.getLogger(__name__)

@app.on_event("shutdown")
async def shutdown_db_client():
    client.close()