// Helper to extract text
function getText(selector, context = document) {
  const el = context.querySelector(selector);
  return el ? el.innerText.trim() : '';
}

function getAttr(selector, attr, context = document) {
  const el = context.querySelector(selector);
  return el ? el.getAttribute(attr) : '';
}

// Main logic
chrome.storage.local.get(['scrapingState', 'scrapedMovies'], function(result) {
  const state = result.scrapingState;
  
  if (state && state.status === 'active') {
    console.log('Douban Scraper: Resuming scraping...', state);
    setTimeout(() => processPage(state), 2000); // Small delay to let page load
  }
});

chrome.runtime.onMessage.addListener(function(request, sender, sendResponse) {
  if (request.action === 'startScraping') {
    console.log('Douban Scraper: Starting new scrape...');
    startScraping(request.config);
  } else if (request.action === 'stopScraping') {
    chrome.storage.local.remove('scrapingState');
    console.log('Douban Scraper: Stopped.');
  }
});

function startScraping(config) {
  // Check if we are on a movie detail page
  if (!location.href.match(/movie\.douban\.com\/subject\/\d+\/?$/)) {
    alert('Please start scraping from a Douban movie detail page.');
    return;
  }

  const movieData = extractMovieDetail();
  
  const newState = {
    status: 'active',
    movieId: movieData.id,
    movieData: movieData,
    maxPages: config.maxPages || 5,
    currentPage: 0,
    comments: []
  };

  chrome.storage.local.set({ scrapingState: newState }, function() {
    // Navigate to comments page
    const commentsLink = document.querySelector('#comments-section .mod-hd a');
    if (commentsLink) {
      window.location.href = commentsLink.href;
    } else {
        // Fallback if "all comments" link not found, try constructing URL
        window.location.href = location.href.replace(/\/$/, '') + '/comments?status=P';
    }
  });
}

function processPage(state) {
  // Check if we are on comments page
  if (location.href.includes('/comments')) {
    scrapeComments(state);
  } else if (location.href.match(/movie\.douban\.com\/subject\/\d+\/?$/)) {
     // If we somehow ended up back at detail page, or reload happened
     // Try to go to comments if we haven't started
     if (state.comments.length === 0) {
         const commentsLink = document.querySelector('#comments-section .mod-hd a');
         if (commentsLink) window.location.href = commentsLink.href;
     }
  }
}

function extractMovieDetail() {
  const id = location.href.match(/subject\/(\d+)/)[1];
  return {
    id: id,
    title: getText('h1 span[property="v:itemreviewed"]'),
    year: getText('h1 span.year').replace(/[()]/g, ''),
    director: getText('a[rel="v:directedBy"]'),
    actors: Array.from(document.querySelectorAll('a[rel="v:starring"]')).map(el => el.innerText).slice(0, 5),
    genres: Array.from(document.querySelectorAll('span[property="v:genre"]')).map(el => el.innerText),
    rating: getText('strong.ll.rating_num'),
    summary: getText('span[property="v:summary"]'),
    url: location.href
  };
}

function scrapeComments(state) {
  const commentItems = document.querySelectorAll('.comment-item');
  const newComments = [];

  commentItems.forEach(item => {
    try {
      const ratingClass = item.querySelector('.comment-info span.rating')?.className || '';
      const ratingMatch = ratingClass.match(/allstar(\d+)/);
      const score = ratingMatch ? parseInt(ratingMatch[1]) / 10 : 0;

      newComments.push({
        user: getText('.comment-info a', item),
        date: getText('.comment-time', item),
        rating: score,
        content: getText('.short', item),
        votes: parseInt(getText('.votes', item) || '0')
      });
    } catch (e) {
      console.error('Error parsing comment:', e);
    }
  });

  state.comments = state.comments.concat(newComments);
  state.currentPage++;

  console.log(`Scraped ${newComments.length} comments. Page ${state.currentPage}/${state.maxPages}`);

  // Check if we should continue
  const nextBtn = document.querySelector('a.next');
  if (state.currentPage < state.maxPages && nextBtn) {
    // Save state and click next
    chrome.storage.local.set({ scrapingState: state }, function() {
      // Add random delay 1-3 seconds
      const delay = 1000 + Math.random() * 2000;
      setTimeout(() => {
        nextBtn.click();
      }, delay);
    });
  } else {
    // Finish
    finishScraping(state);
  }
}

function finishScraping(state) {
  state.movieData.comments = state.comments;
  
  // Save to permanent storage
  chrome.storage.local.get(['scrapedMovies'], function(result) {
    const movies = result.scrapedMovies || [];
    // Remove existing if any
    const existingIndex = movies.findIndex(m => m.id === state.movieData.id);
    if (existingIndex > -1) {
      movies[existingIndex] = state.movieData;
    } else {
      movies.push(state.movieData);
    }

    chrome.storage.local.set({ 
      scrapedMovies: movies,
      scrapingState: null // Clear active state
    }, function() {
      alert('Scraping completed! Data saved.');
      chrome.runtime.sendMessage({ action: 'scrapingFinished' });
    });
  });
}
