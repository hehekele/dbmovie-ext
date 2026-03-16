interface ScrapedMovie {
  id: string;
  title: string;
  comments: any[];
}

interface StorageResult {
  batchQueue?: string[];
  processedIds?: string[];
  scrapedMovies?: ScrapedMovie[];
  scrapingStatus?: 'running' | 'paused' | 'stopped';
}

document.addEventListener('DOMContentLoaded', () => {
  const addQueueBtn = document.getElementById('addQueueBtn') as HTMLButtonElement;
  const clearQueueBtn = document.getElementById('clearQueueBtn') as HTMLButtonElement;
  const startBatchBtn = document.getElementById('startBatchBtn') as HTMLButtonElement;
  const pauseBtn = document.getElementById('pauseBtn') as HTMLButtonElement;
  const resumeBtn = document.getElementById('resumeBtn') as HTMLButtonElement;
  const stopBtn = document.getElementById('stopBtn') as HTMLButtonElement;
  const downloadBtn = document.getElementById('downloadBtn') as HTMLButtonElement;
  const exportMoviesBtn = document.getElementById('exportMoviesBtn') as HTMLButtonElement;
  const exportCommentsBtn = document.getElementById('exportCommentsBtn') as HTMLButtonElement;
  const resetAllBtn = document.getElementById('resetAllBtn') as HTMLButtonElement;
  const extractPageBtn = document.getElementById('extractPageBtn') as HTMLButtonElement;
  
  const movieIdsInput = document.getElementById('movieIds') as HTMLTextAreaElement;
  const queueCountEl = document.getElementById('queueCount') as HTMLElement;
  const processedCountEl = document.getElementById('processedCount') as HTMLElement;
  const statusDiv = document.getElementById('status') as HTMLDivElement;

  // 1. Queue Management
  const addToQueue = (ids: string[]) => {
    chrome.storage.local.get(['batchQueue'], (result: StorageResult) => {
      const currentQueue = result.batchQueue || [];
      const newQueue = [...new Set([...currentQueue, ...ids])]; // Dedupe
      chrome.storage.local.set({ batchQueue: newQueue }, () => {
        updateUI();
        statusDiv.textContent = `Added ${ids.length} movies to queue.`;
      });
    });
  };

  const updateUI = () => {
    chrome.storage.local.get(['batchQueue', 'processedIds', 'scrapingStatus'], (result: StorageResult) => {
      queueCountEl.textContent = (result.batchQueue || []).length.toString();
      processedCountEl.textContent = (result.processedIds || []).length.toString();
      
      const status = result.scrapingStatus || 'stopped';
      
      // Update Buttons based on status
      if (status === 'running') {
          startBatchBtn.style.display = 'none';
          pauseBtn.style.display = 'inline-block';
          resumeBtn.style.display = 'none';
          stopBtn.style.display = 'inline-block';
          statusDiv.className = 'status-box warning';
          statusDiv.textContent = 'Running...';
      } else if (status === 'paused') {
          startBatchBtn.style.display = 'none';
          pauseBtn.style.display = 'none';
          resumeBtn.style.display = 'inline-block';
          stopBtn.style.display = 'inline-block';
          statusDiv.className = 'status-box warning';
          statusDiv.textContent = 'Paused. Click Resume to continue.';
      } else {
          startBatchBtn.style.display = 'inline-block';
          pauseBtn.style.display = 'none';
          resumeBtn.style.display = 'none';
          stopBtn.style.display = 'none';
          statusDiv.className = 'status-box';
      }
    });
  };

  // Initial UI Update
  updateUI();

  addQueueBtn.addEventListener('click', async () => {
    const rawInput = movieIdsInput.value;
    const newIds = rawInput.split(/[\s,]+/).map(id => id.trim()).filter(id => id.length > 0);
    
    if (newIds.length === 0) return;

    addToQueue(newIds);
  });

  // 2. Clear Queue
  clearQueueBtn.addEventListener('click', () => {
    chrome.storage.local.set({ batchQueue: [] }, () => {
      updateUI();
      statusDiv.textContent = 'Queue cleared.';
    });
  });

  // 3. Start Batch
  const batchLimitInput = document.getElementById('batchLimit') as HTMLInputElement;
  const minDelayInput = document.getElementById('minDelay') as HTMLInputElement;
  const maxDelayInput = document.getElementById('maxDelay') as HTMLInputElement;

  startBatchBtn.addEventListener('click', () => {
    chrome.storage.local.get(['batchQueue'], (result: StorageResult) => {
      if (!result.batchQueue || result.batchQueue.length === 0) {
        statusDiv.textContent = 'Error: Queue is empty!';
        return;
      }
      
      const config = {
          maxMovies: parseInt(batchLimitInput.value) || 50,
          delayRange: [
              parseInt(minDelayInput.value) || 30,
              parseInt(maxDelayInput.value) || 60
          ]
      };

      chrome.storage.local.set({ 
           scrapingStatus: 'running',
           batchConfig: config,
           sessionProcessedCount: 0, // Reset session counter
           lastScrapeTime: 0 // Reset timer to allow immediate start
       }, () => {
         statusDiv.textContent = `Batch started. Limit: ${config.maxMovies}.`;
         sendMessageToActiveTab('startBatch');
       });
    });
  });

  // 4. Pause
  pauseBtn.addEventListener('click', () => {
    chrome.storage.local.set({ scrapingStatus: 'paused' }, () => {
      updateUI();
      statusDiv.textContent = 'Pausing after current task...';
    });
  });

  // 5. Resume
  resumeBtn.addEventListener('click', () => {
    chrome.storage.local.set({ scrapingStatus: 'running', lastScrapeTime: 0 }, () => {
      updateUI();
      statusDiv.textContent = 'Resuming...';
      // Force trigger next step
      sendMessageToActiveTab('startBatch');
    });
  });
  
  // 5b. Stop
  stopBtn.addEventListener('click', () => {
      chrome.storage.local.set({ scrapingStatus: 'stopped' }, () => {
          updateUI();
          statusDiv.textContent = 'Stopped.';
      });
  });

  // Helper: Send message to active tab (Orchestrator)
  function sendMessageToActiveTab(action: string) {
      chrome.tabs.query({active: true, currentWindow: true}, (tabs) => {
         const activeTab = tabs[0];
         if (activeTab?.id) {
             chrome.tabs.sendMessage(activeTab.id, { action: action }, () => {
                 if (chrome.runtime.lastError) {
                      statusDiv.textContent = 'Error: Refresh page and try again.';
                      statusDiv.className = 'status-box error';
                  } else {
                      updateUI();
                  }
              });
          }
      });
  }

  // Helper: Download as JSONL
  const downloadJSONL = (data: any[], filename: string) => {
    if (data.length === 0) {
      statusDiv.textContent = 'No data to export.';
      return;
    }
    const jsonl = data.map(item => JSON.stringify(item)).join('\n');
    const blob = new Blob([jsonl], { type: 'application/x-jsonlines' });
    const url = URL.createObjectURL(blob);
    chrome.downloads.download({
      url: url,
      filename: filename,
      saveAs: true
    });
  };

  // 6. Export List Data (movies.jsonl)
  downloadBtn.textContent = 'Export List Data (movies.jsonl)';
  downloadBtn.addEventListener('click', () => {
    chrome.storage.local.get(['scrapedMovies'], (result: StorageResult) => {
      const movies = result.scrapedMovies || [];
      // Export basic metadata from list page
      const listData = movies.map(m => ({
          id: m.id,
          title: m.title,
          rating: m.rating,
          cover: m.cover,
          source_category: m.source_category || 'Unknown',
          genres: m.genres || [],
          rank: m.rank || -1,
          status: m.status || 'listed'
      }));
      downloadJSONL(listData, `movies_${new Date().getTime()}.jsonl`);
    });
  });

  // 6a. Export Details (detail.jsonl)
  exportMoviesBtn.textContent = 'Export Details (detail.jsonl)';
  exportMoviesBtn.addEventListener('click', () => {
    chrome.storage.local.get(['scrapedMovies'], (result: StorageResult) => {
        const movies = result.scrapedMovies || [];
        // Filter only fully scraped movies or include partials? User wants "Detail info".
        // Let's export what we have, but prioritize scraped ones.
        const detailData = movies
            .filter(m => m.status === 'scraped' || m.directors) // Has details
            .map(m => ({
                id: m.id,
                title: m.title,
                rating: m.rating,
                rating_count: m.rating_count || m.votes || 0,
                genres: m.genres || [],
                summary: m.summary || '',
                directors: m.directors || [],
                writers: m.writers || [],
                actors: m.actors || (m.cast ? [m.cast] : []),
                regions: m.regions || (m.country ? [m.country] : []),
                release_dates: m.release_dates || (m.date ? [m.date] : []),
                runtime: m.runtime || 0,
                alternate_titles: m.alternate_titles || (m.alias ? [m.alias] : []),
                imdb_id: m.imdb_id || m.imdb || '',
                crawl_time: m.crawl_time || new Date().toISOString()
            }));

        downloadJSONL(detailData, `detail_${new Date().getTime()}.jsonl`);
    });
  });

  // 6b. Export Comments (reviews.jsonl)
  exportCommentsBtn.textContent = 'Export Reviews (reviews.jsonl)';
  exportCommentsBtn.addEventListener('click', () => {
    chrome.storage.local.get(['scrapedMovies'], (result: StorageResult) => {
        const movies = result.scrapedMovies || [];
        const allComments: any[] = [];
        
        movies.forEach(m => {
            if (m.comments && m.comments.length > 0) {
                m.comments.forEach((c: any) => {
                    allComments.push({
                        id: c.id || c._id || `review_${Math.random().toString(36).substr(2, 9)}`,
                        movie_id: c.movie_id || m.id,
                        userid: c.userid || c.userId,
                        username: c.username || c.user,
                        rating: c.rating,
                        date: c.date,
                        content: c.content,
                        votes: c.votes,
                        crawl_time: c.crawl_time || new Date().toISOString()
                    });
                });
            }
        });

        downloadJSONL(allComments, `reviews_${new Date().getTime()}.jsonl`);
    });
  });

  // 7. Reset All
  resetAllBtn.addEventListener('click', () => {
    if (confirm('This will wipe ALL scraped data, queue, and history. Continue?')) {
      chrome.storage.local.set({
        batchQueue: [],
        processedIds: [],
        scrapedMovies: [],
        scrapingStatus: 'stopped',
        scrapingState: null
      }, () => {
        updateUI();
        statusDiv.textContent = 'All data reset.';
      });
    }
  });

  // 8. Extract from Page (Robust Version)
  extractPageBtn.addEventListener('click', () => {
    statusDiv.textContent = 'Scanning page for Movie IDs...';
    statusDiv.className = 'status-box';
    extractPageBtn.disabled = true;

    chrome.tabs.query({active: true, currentWindow: true}, (tabs) => {
      const activeTab = tabs[0];
      if (!activeTab?.id) {
        statusDiv.textContent = 'Error: No active tab found.';
        statusDiv.className = 'status-box error';
        extractPageBtn.disabled = false;
        return;
      }

      // Send message
      chrome.tabs.sendMessage(activeTab.id, { action: 'extractIds' }, (response) => {
        extractPageBtn.disabled = false;

        // Error handling: Content Script not ready
        if (chrome.runtime.lastError) {
          console.warn('Content script error:', chrome.runtime.lastError.message);
          
          if (activeTab.url?.includes('movie.douban.com')) {
             statusDiv.textContent = 'Reloading page to activate scraper...';
             statusDiv.className = 'status-box warning';
             
             chrome.tabs.reload(activeTab.id, {}, () => {
                 setTimeout(() => {
                     statusDiv.textContent = 'Page reloaded. Please try again.';
                     statusDiv.className = 'status-box';
                 }, 1500);
             });
          } else {
             statusDiv.textContent = 'Error: Not a Douban movie page!';
             statusDiv.className = 'status-box error';
          }
          return;
        }
        
        // Success handling
        if (response && response.ids && response.ids.length > 0) {
          // Check if response contains objects or strings
          const extractedMovies = response.ids; // Array of objects now
          
          chrome.storage.local.get(['batchQueue', 'processedIds', 'scrapedMovies'], (result: StorageResult) => {
             const currentQueue = result.batchQueue || [];
             const processedIds = new Set(result.processedIds || []);
             const currentMovies = result.scrapedMovies || [];
             
             const newIds: string[] = [];
             let addedCount = 0;

             extractedMovies.forEach((m: any) => {
                 // 1. Add ID to queue if not processed and not in queue
                 if (!processedIds.has(m.id) && !currentQueue.includes(m.id)) {
                     newIds.push(m.id);
                 }
                 
                 // 2. Save Metadata IMMEDIATELY to scrapedMovies if not exists
                 const existingMovieIndex = currentMovies.findIndex(ex => ex.id === m.id);
                 if (existingMovieIndex === -1) {
                     currentMovies.push({
                         id: m.id,
                         title: m.title || 'Unknown',
                         rating: m.rating || 0,
                         cover: m.cover || '',
                         comments: [],
                         status: 'listed' // New status
                     });
                     addedCount++;
                 } else if (currentMovies[existingMovieIndex].status === 'listed' && (!currentMovies[existingMovieIndex].title || currentMovies[existingMovieIndex].title === 'Unknown')) {
                     // Update metadata if it was a placeholder
                     currentMovies[existingMovieIndex].title = m.title;
                     currentMovies[existingMovieIndex].rating = m.rating;
                     currentMovies[existingMovieIndex].cover = m.cover;
                 }
             });

             const updatedQueue = [...currentQueue, ...newIds];
             
             chrome.storage.local.set({ 
                 batchQueue: updatedQueue,
                 scrapedMovies: currentMovies
             }, () => {
                 updateUI();
                 statusDiv.textContent = `Found ${extractedMovies.length} movies. Added ${newIds.length} to queue. Saved ${addedCount} new metadata.`;
             });
          });

        } else {
          statusDiv.textContent = 'No Movie IDs found on this page. Try scrolling down!';
          statusDiv.className = 'status-box warning';
        }
      });
    });
  });

  // 9. Auto-Extract Button Logic
  // Ensure we grab the button element first - checking if it exists
  const toggleAutoExtractBtn = document.getElementById('toggleAutoExtractBtn') as HTMLButtonElement;
  const targetCountInput = document.getElementById('targetCount') as HTMLInputElement;
  // let isAutoExtracting = false; // This state will now be managed by chrome.storage.local

  // Function to update the Auto-Extract button UI
  const updateAutoExtractButtonUI = (isExtracting: boolean, targetCount: number = 0) => {
      if (isExtracting) {
          toggleAutoExtractBtn.textContent = `Stop Auto-Extract (Target: ${targetCount})`;
          toggleAutoExtractBtn.classList.remove('btn-info');
          toggleAutoExtractBtn.classList.add('btn-danger');
          statusDiv.textContent = `Auto-Extract running. Scroll page to collect ${targetCount} movies...`;
          statusDiv.className = 'status-box warning';
      } else {
          toggleAutoExtractBtn.textContent = 'Start Auto-Extract (Manual Scroll)';
          toggleAutoExtractBtn.classList.remove('btn-danger');
          toggleAutoExtractBtn.classList.add('btn-info');
          statusDiv.textContent = 'Auto-Extract stopped.';
          statusDiv.className = 'status-box';
      }
  };

  // Initial check for auto-extract state when popup opens
  chrome.storage.local.get(['isAutoExtracting', 'autoExtractTarget'], (result) => {
      if (result.isAutoExtracting) {
          updateAutoExtractButtonUI(true, result.autoExtractTarget);
      } else {
          updateAutoExtractButtonUI(false);
      }
  });

  if (toggleAutoExtractBtn) {
      toggleAutoExtractBtn.addEventListener('click', () => {
        chrome.tabs.query({active: true, currentWindow: true}, (tabs) => {
            const activeTab = tabs[0];
            if (!activeTab?.id) return;

            // Check current state from storage, not local variable
            chrome.storage.local.get(['isAutoExtracting'], (result) => {
                const currentIsAutoExtracting = result.isAutoExtracting || false;

                if (!currentIsAutoExtracting) {
                    // Start
                    const target = parseInt(targetCountInput.value) || 100;
                    
                    // Use robust messaging
                    chrome.tabs.sendMessage(activeTab.id, { 
                        action: 'startAutoExtract', 
                        targetCount: target 
                    }, () => {
                        if (chrome.runtime.lastError) {
                            console.warn('Communication error:', chrome.runtime.lastError.message);
                            // Try to reload if script is missing
                            statusDiv.textContent = 'Error: Reloading page to activate scraper...';
                            statusDiv.className = 'status-box warning';
                            chrome.tabs.reload(activeTab.id!, {}, () => {
                                 statusDiv.textContent = 'Page reloaded. Please try clicking again.';
                                 statusDiv.className = 'status-box';
                            });
                        } else {
                            // State will be updated by content script sending autoExtractStatusUpdate
                            // updateAutoExtractButtonUI(true, target);
                        }
                    });

                } else {
                    // Stop
                    chrome.tabs.sendMessage(activeTab.id, { action: 'stopAutoExtract' }, () => {
                        // State will be updated by content script sending autoExtractStatusUpdate
                        // updateAutoExtractButtonUI(false);
                    });
                }
            });
        });
      });
  }

  // Listen for progress updates AND auto-extract status updates
  chrome.runtime.onMessage.addListener((request) => {
    if (request.action === 'updateProgress') {
      updateUI();
      statusDiv.textContent = request.message;
      if (request.isError) statusDiv.className = 'status-box error';
    } else if (request.action === 'autoExtractStatusUpdate') {
        updateAutoExtractButtonUI(request.isAutoExtracting, request.targetCount);
    }
  });
});
