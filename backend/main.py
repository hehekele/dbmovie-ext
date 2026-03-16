from fastapi import FastAPI, HTTPException, UploadFile, File
from pydantic import BaseModel
from typing import List, Optional
import json
import pandas as pd
# import chromadb # Import later when needed

app = FastAPI(title="Douban Movie Recommender API")

class Movie(BaseModel):
    id: str
    title: str
    comments: List[dict]

@app.get("/")
def read_root():
    return {"status": "ok", "message": "Douban Movie Recommender API is running"}

@app.post("/import")
async def import_movies(file: UploadFile = File(...)):
    """
    Import scraped JSON file from extension.
    """
    try:
        content = await file.read()
        data = json.loads(content)
        
        # Basic validation
        if not isinstance(data, list):
            raise HTTPException(status_code=400, detail="Invalid JSON format. Expected a list of movies.")
            
        movies = [Movie(**item) for item in data]
        
        # TODO: Process data into ChromaDB and Pandas here
        
        return {"status": "success", "imported_count": len(movies)}
    except Exception as e:
        raise HTTPException(status_code=500, detail=str(e))

if __name__ == "__main__":
    import uvicorn
    uvicorn.run(app, host="0.0.0.0", port=8000)
