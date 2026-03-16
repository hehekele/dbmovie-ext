document.addEventListener('DOMContentLoaded', function() {
  const scrapeBtn = document.getElementById('scrapeBtn');
  const stopBtn = document.getElementById('stopBtn');
  const downloadBtn = document.getElementById('downloadBtn');
  const clearBtn = document.getElementById('clearBtn');
  const statusDiv = document.getElementById('status');
  const maxPagesInput = document.getElementById('maxPages');

  // Load status from storage
  chrome.storage.local.get(['scrapingStatus', 'scrapedMovies'], function(result) {
    if (result.scrapingStatus === 'running') {
      setRunningState();
    }
    updateStatusText(result.scrapedMovies || []);
  });

  scrapeBtn.addEventListener('click', function() {
    const maxPages = parseInt(maxPagesInput.value) || 5;
    
    chrome.tabs.query({active: true, currentWindow: true}, function(tabs) {
      const activeTab = tabs[0];
      if (!activeTab.url.includes('movie.douban.com/subject/')) {
        statusDiv.textContent = 'Error: Not a Douban movie page!';
        return;
      }

      setRunningState();
      
      // Send message to content script to start scraping
      chrome.tabs.sendMessage(activeTab.id, {
        action: 'startScraping',
        config: { maxPages: maxPages }
      });
    });
  });

  stopBtn.addEventListener('click', function() {
    chrome.tabs.query({active: true, currentWindow: true}, function(tabs) {
      chrome.tabs.sendMessage(tabs[0].id, { action: 'stopScraping' });
      setStoppedState();
      statusDiv.textContent = 'Scraping stopped by user.';
    });
  });

  downloadBtn.addEventListener('click', function() {
    chrome.storage.local.get(['scrapedMovies'], function(result) {
      const movies = result.scrapedMovies || [];
      if (movies.length === 0) {
        statusDiv.textContent = 'No data to download.';
        return;
      }

      const blob = new Blob([JSON.stringify(movies, null, 2)], {type: 'application/json'});
      const url = URL.createObjectURL(blob);
      const timestamp = new Date().toISOString().replace(/[:.]/g, '-');
      
      chrome.downloads.download({
        url: url,
        filename: `douban_movies_${timestamp}.json`,
        saveAs: true
      });
    });
  });

  clearBtn.addEventListener('click', function() {
    if (confirm('Are you sure you want to clear all scraped data?')) {
      chrome.storage.local.set({ scrapedMovies: [] }, function() {
        statusDiv.textContent = 'Data cleared.';
        updateStatusText([]);
      });
    }
  });

  // Listen for messages from content script or background
  chrome.runtime.onMessage.addListener(function(request, sender, sendResponse) {
    if (request.action === 'updateStatus') {
      statusDiv.textContent = request.message;
    } else if (request.action === 'scrapingFinished') {
      setStoppedState();
      statusDiv.textContent = 'Scraping finished!';
      
      // Update count
      chrome.storage.local.get(['scrapedMovies'], function(result) {
        updateStatusText(result.scrapedMovies || []);
      });
    }
  });

  function setRunningState() {
    scrapeBtn.disabled = true;
    stopBtn.disabled = false;
    chrome.storage.local.set({ scrapingStatus: 'running' });
  }

  function setStoppedState() {
    scrapeBtn.disabled = false;
    stopBtn.disabled = true;
    chrome.storage.local.set({ scrapingStatus: 'stopped' });
  }

  function updateStatusText(movies) {
    const count = movies.length;
    statusDiv.textContent = `Ready. Stored movies: ${count}`;
  }
});
