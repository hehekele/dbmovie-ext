export default defineBackground(() => {
  console.log('Douban Scraper Background Loaded');

  chrome.runtime.onMessage.addListener((request, sender, sendResponse) => {
    if (request.action === 'navigate') {
      if (sender.tab?.id) {
        chrome.tabs.update(sender.tab.id, { url: request.url });
      }
    } else if (request.action === 'openTab') {
      // Orchestrator opening a new Worker tab
      chrome.tabs.create({ url: request.url, active: true }, (tab) => {
          // Optional: Track worker tab ID if needed
      });
    } else if (request.action === 'closeTab') {
      // Worker closing itself
      if (sender.tab?.id) {
          chrome.tabs.remove(sender.tab.id);
      }
    } else if (request.action === 'updateProgress') {
      // Forward to Popup (optional, mostly handled by storage)
    } else if (request.action === 'autoExtractData') {
      console.log('[Background] Received autoExtractData:', request.movies.length, 'movies from tab', sender.tab?.id);
      const newMovies = request.movies;
      
      chrome.storage.local.get(['scrapedMovies', 'processedIds', 'batchQueue'], (result) => {
          const movies = result.scrapedMovies || [];
          const processed = new Set(result.processedIds || []);
          const queue = result.batchQueue || [];
          
          let addedCount = 0;
          let updatedCount = 0;
          
          newMovies.forEach((m: any) => {
              const existingIndex = movies.findIndex((ex: any) => ex.id === m.id);
              
              if (existingIndex === -1) {
                movies.push({
                    id: m.id,
                    title: m.title || 'Unknown',
                    rating: m.rating || 0,
                    cover: m.cover || '',
                    source_categories: m.source_category ? [m.source_category] : [],
                    genres: m.genres || [],
                    rank: m.rank || -1,
                    comments: [],
                    status: 'listed'
                });
                addedCount++;
                
                if (!processed.has(m.id) && !queue.includes(m.id)) {
                    queue.push(m.id);
                }
            } else { // Movie already exists
                 const existing = movies[existingIndex];
                 
                 // Merge Source Categories
                 if (m.source_category && !existing.source_categories.includes(m.source_category)) {
                     existing.source_categories.push(m.source_category);
                 }
                 
                 // Update metadata if it was a placeholder or less complete
                 if (existing.status === 'listed') { // Only update if it's still just a listed movie
                     if (m.title && m.title !== 'Unknown') existing.title = m.title;
                     if (m.rating) existing.rating = m.rating;
                     if (m.cover) existing.cover = m.cover;
                     if (m.rank && m.rank !== -1) existing.rank = m.rank;
                     if (m.genres && m.genres.length > 0) existing.genres = m.genres;
                 }
                 updatedCount++;
            }
          });
          
          console.log(`[Background] AutoExtractData: Added ${addedCount}, Updated ${updatedCount}. Total scrapedMovies: ${movies.length}`);

          chrome.storage.local.set({ 
              scrapedMovies: movies,
              batchQueue: queue 
          }, () => {
              sendResponse({ totalCount: movies.length });
          });
      });
      return true; // Keep channel open for async response
    } else if (request.action === 'autoExtractStatusUpdate') {
        // This message is sent by content script to update popup UI state
        // We don't need to do anything here, as popup directly listens to storage changes
        // or receives this message and updates its own UI.
        // However, we can log it for debugging.
        console.log(`[Background] AutoExtractStatusUpdate: isAutoExtracting=${request.isAutoExtracting}, targetCount=${request.targetCount}`);
    }
  });
});
