export default defineContentScript({
  matches: [
    '*://movie.douban.com/*' 
  ],
  runAt: 'document_idle',
  main() {
    console.log('Douban Scraper Content Script Loaded (v1.3)');
    
    // Notify background that we are alive (Heartbeat)
    chrome.runtime.sendMessage({ action: 'contentScriptReady' });

    const sleep = (ms: number) => new Promise(resolve => setTimeout(resolve, ms));

    function getText(selector: string, context: Element | Document = document): string {
      const el = context.querySelector(selector) as HTMLElement;
      return el ? el.innerText.trim() : '';
    }

    function navigateTo(url: string) {
      if (!url || url.startsWith('javascript')) return;
      chrome.runtime.sendMessage({ action: 'navigate', url: url });
    }

    function reportProgress(message: string, isError = false) {
      chrome.runtime.sendMessage({ action: 'updateProgress', message, isError });
    }

    // --- Dispatcher ---
    if (location.href.includes('subject')) {
      // Defer execution slightly to ensure functions are defined/hoisted? 
      // Actually, in ES modules/TS, hoisting works if they are top-level.
      // But let's check if handleMoviePage is actually defined below.
      // It seems I might have deleted handleMoviePage definition in previous SearchReplace?
      // Let me re-add it or find where it went.
      // Wait, in the Read output, I see 'handleListPage' and 'processNextInQueue', but I DON'T SEE 'handleMoviePage' definition!
      // It was lost! I need to re-implement it.
      setTimeout(handleMoviePage, 100); 
    } else {
      // List Page Logic (Orchestrator)
      handleListPage();
    }

    // --- Message Listener ---
    chrome.runtime.onMessage.addListener((request, sender, sendResponse) => {
      if (request.action === 'startBatch') {
        // Only start if we are on a list page or popup triggered it explicitly
        // If we are on a movie page, we are a worker, so we ignore 'startBatch' usually,
        // UNLESS this is the first open. But 'processNextInQueue' handles the flow.
        // Actually, we want the CURRENT tab to become the Orchestrator.
        if (!location.href.includes('subject')) {
             console.log('Starting Batch as Orchestrator...');
             processNextInQueue();
        }
      } 
      else if (request.action === 'extractIds') {
        // Synchronous extraction requested by Popup
        const movies = extractIdsFromPage();
        sendResponse({ ids: movies }); // Note: 'ids' now contains movie objects
      }
      else if (request.action === 'startAutoExtract') {
        startAutoExtraction(request.targetCount);
        sendResponse({ status: 'started' });
      }
      else if (request.action === 'stopAutoExtract') {
        stopAutoExtraction();
        sendResponse({ status: 'stopped' });
      }
    });

    // --- Auto Extraction Logic ---
    let autoExtractInterval: any = null;
    let autoExtractTarget = 0;
    let isAutoExtracting = false; // Track state within content script

    async function startAutoExtraction(target: number) {
        if (autoExtractInterval) clearInterval(autoExtractInterval);
        autoExtractTarget = target;
        isAutoExtracting = true;
        
        // Persist state to storage
        await chrome.storage.local.set({ isAutoExtracting: true, autoExtractTarget: target });
        // Notify popup to update its UI
        chrome.runtime.sendMessage({ action: 'autoExtractStatusUpdate', isAutoExtracting: true, targetCount: target });
        
        console.log(`Starting auto-extraction. Target: ${target}`);
        
        // Create a floating counter on the page
        let counter = document.getElementById('db-scraper-counter');
        if (!counter) {
            counter = document.createElement('div');
            counter.id = 'db-scraper-counter';
            counter.style.cssText = 'position:fixed; top:10px; right:10px; background:rgba(0,0,0,0.8); color:white; padding:10px; z-index:99999; border-radius:5px; font-size:14px;';
            document.body.appendChild(counter);
        }
        counter.innerText = 'Auto-Extract Active. Please Scroll...';

        autoExtractInterval = setInterval(() => {
            const movies = extractIdsFromPage();
            console.log('[Content Script] Extracted movies for auto-extract:', movies.length, movies);
            
            // Send discovered movies to background/popup to save
            if (movies.length > 0) {
                chrome.runtime.sendMessage({ 
                    action: 'autoExtractData', 
                    movies: movies
                }, (response) => {
                    console.log(`[Content Script] Message response: totalCount=${response?.totalCount}, autoExtractTarget=${autoExtractTarget}`);
                    if (response && response.totalCount >= autoExtractTarget) {
                        stopAutoExtraction();
                        alert(`Target reached! Collected ${response.totalCount} movies.`);
                    } else if (response) {
                        const counter = document.getElementById('db-scraper-counter');
                        if (counter) counter.innerText = `Collected: ${response.totalCount} / ${autoExtractTarget}\nKeep Scrolling...`;
                    }
                });
            }
        }, 2000); // Check every 2 seconds
    }

    async function stopAutoExtraction() {
        console.log('[Content Script] stopAutoExtraction called. Current autoExtractTarget:', autoExtractTarget);
        if (autoExtractInterval) {
            clearInterval(autoExtractInterval);
            autoExtractInterval = null;
        }
        isAutoExtracting = false;
        // Persist state to storage
        await chrome.storage.local.set({ isAutoExtracting: false, autoExtractTarget: 0 });
        // Notify popup to update its UI
        chrome.runtime.sendMessage({ action: 'autoExtractStatusUpdate', isAutoExtracting: false });

        const counter = document.getElementById('db-scraper-counter');
        if (counter) counter.remove();
        console.log('Auto-extraction stopped.');
    }

    // --- Helper: Extract Category ---
    function getCategoryFromPage(): string {
        console.log('[getCategoryFromPage] Current URL:', location.href);
        const url = new URL(location.href);

        // 1. Priority: URL Param (Most reliable for Typerank)
        const typeName = url.searchParams.get('type_name');
        if (typeName) {
            const decodedTypeName = decodeURIComponent(typeName);
            console.log('[getCategoryFromPage] Found type_name in URL:', typeName, 'Decoded:', decodedTypeName);
            return decodedTypeName;
        }

        // 2. Priority: URL Path (Tags)
        if (url.pathname.includes('/tag/')) {
            try {
                const tagCategory = decodeURIComponent(url.pathname.split('/tag/')[1].split('?')[0]);
                console.log('[getCategoryFromPage] Found tag in URL path:', tagCategory);
                return tagCategory;
            } catch (e) {
                console.warn('[getCategoryFromPage] Error decoding tag from URL path:', e);
            }
        }

        // 3. Priority: Page Title (H1)
        const h1 = document.querySelector('h1');
        if (h1) {
            const text = h1.innerText.trim();
            console.log('[getCategoryFromPage] Found H1 text:', text);
            if (text.includes('分类排行榜')) {
                const parts = text.split('-');
                if (parts.length > 1) {
                    const h1Category = parts[parts.length - 1].trim();
                    console.log('[getCategoryFromPage] Extracted from H1 (分类排行榜):', h1Category);
                    return h1Category;
                }
            }
            if (text.includes('Top 250')) {
                console.log('[getCategoryFromPage] Extracted from H1 (Top 250): Top 250');
                return 'Top 250';
            }
            if (text.includes('热门电影')) {
                console.log('[getCategoryFromPage] Extracted from H1 (热门电影): 热门电影');
                return '热门电影';
            }
        }
        
        // 4. Fallback: Document Title
        if (document.title.includes('分类排行榜')) {
             const parts = document.title.split('-');
             if (parts.length > 1) {
                 const docTitleCategory = parts[0].replace('豆瓣电影分类排行榜', '').trim();
                 console.log('[getCategoryFromPage] Extracted from Document Title (分类排行榜):', docTitleCategory);
                 return docTitleCategory;
             }
        }

        // 5. Fallback URL Patterns
        if (url.pathname.includes('/chart')) {
            console.log('[getCategoryFromPage] Extracted from URL path (Chart): 排行榜');
            return '排行榜';
        }
        if (url.pathname.includes('/top250')) {
            console.log('[getCategoryFromPage] Extracted from URL path (Top250): Top250');
            return 'Top250';
        }
        
        console.log('[getCategoryFromPage] Final fallback: Unknown');
        return 'Unknown';
    }

    // --- Extraction Logic ---
    function extractIdsFromPage(): any[] {
      // 1. Typerank / Chart / Tag Page
      const category = getCategoryFromPage();
      console.log('[extractIdsFromPage] Category obtained:', category);
      const items = document.querySelectorAll('.movie-content, .item, .pl2, .list-wp, .grid-view .item');
      
      const movies: any[] = [];
      
      items.forEach((item, index) => {
        try {
          const link = item.querySelector('a[href*="/subject/"]') as HTMLAnchorElement;
          if (!link) return;
          
          const href = link.getAttribute('href') || '';
          const match = href.match(/subject\/(\d+)/);
          if (!match) return;
          
          const id = match[1];
          // Avoid duplicates in current batch
          if (movies.find(m => m.id === id)) return;

          // Extract Metadata
          let title = '';
          let rating = 0;
          let cover = '';
          let rank = -1;

          // Rank Extraction
           // Typerank: <span class="rank">1</span>
           // Top250: <em class="">1</em>
           const rankEl = item.querySelector('.rank, em');
           if (rankEl) {
               const rText = (rankEl as HTMLElement).innerText;
               if (rText) rank = parseInt(rText);
           }
           
           // Fallback: Use DOM index if rank not found (Note: this is relative to current page load)
           // For infinite scroll pages like Tag search, items are appended, so index+1 is the correct rank.
           if (rank === -1 || isNaN(rank)) {
               rank = index + 1;
           }
          
          // Title Extraction Strategy (Priority based)
          const titleSelectors = [
             '.movie-name-text', // Typerank specific
             '.title',           // Standard lists
             'img[alt]',         // Image alt attribute (very reliable)
             'a[title]'          // Link title attribute
          ];
          
          let titleEl: any = null;
          for (const sel of titleSelectors) {
             titleEl = item.querySelector(sel);
             if (titleEl) {
                 if (sel === 'img[alt]') title = titleEl.alt;
                 else if (sel === 'a[title]') title = titleEl.title;
                 else title = titleEl.innerText.trim();
                 
                 if (title && title !== '') break;
             }
          }
          
          // Fallback: If still no title, try the link text itself but clean it
          if (!title) {
             const linkText = link.innerText.trim();
             if (linkText && linkText.length > 0 && !linkText.includes('评价')) {
                 title = linkText.split('\n')[0]; // Take first line
             }
          }

          // Rating
          const ratingEl = item.querySelector('.rating_num, .rating-num, .pl');
          if (ratingEl) {
             const r = parseFloat((ratingEl as HTMLElement).innerText);
             if (!isNaN(r)) rating = r;
          }

          // Cover
          const imgEl = item.querySelector('img');
          if (imgEl) cover = imgEl.src;

          // Extract Genres from card text if available
          // Typerank: <span class="movie-misc">2008 / 美国 / 剧情 爱情 奇幻</span>
          // Tag: <div class="desc">... / 剧情 / ...</div>
          let genres: string[] = [];
          const miscEl = item.querySelector('.movie-misc, .desc, .pl');
          if (miscEl) {
              const text = (miscEl as HTMLElement).innerText;
              // Simple heuristic: Douban genres are usually after the country/year
              // Split by / and trim. Genres are usually in the last or second to last part.
              // But extracting accurately from list view is hard. We'll store the raw text or best effort.
              // For Typerank: "2008 / 美国 / 剧情 爱情" -> parts[2]
              const parts = text.split('/').map(s => s.trim());
              if (parts.length >= 3) {
                  // Usually the last part contains genres
                  const potentialGenres = parts[parts.length - 1].split(/[\s,]+/).filter(s => s.length > 0);
                  // Filter out common non-genre words if needed (like dates)
                  genres = potentialGenres.filter(g => !/^\d+$/.test(g));
              }
          }

          movies.push({
            id,
            title,
            rating,
            cover,
            source_category: category, // The list we are currently on
            genres: genres,            // Genres extracted from the card text
            rank: rank,
            comments: [], 
            status: 'listed' 
          });
        } catch (e) {
          console.warn('Error extracting item:', e);
        }
      });
      
      // Fallback for simple link lists (if structure is different)
      if (movies.length === 0) {
         const links = document.querySelectorAll('a[href*="/subject/"]');
         links.forEach(link => {
            const href = link.getAttribute('href') || '';
            const match = href.match(/subject\/(\d+)/);
            if (match) {
                const id = match[1];
                if (!movies.find(m => m.id === id)) {
                    movies.push({ id, title: link.innerText.trim() || 'Unknown', comments: [], status: 'listed' });
                }
            }
         });
      }

      console.log(`[Douban Scraper] Extracted ${movies.length} movies with metadata. IDs:`, movies.map(m => m.id));
      return movies;
    }

    // --- Movie Page Logic (Worker) ---
    function handleMoviePage() {
      chrome.storage.local.get(['scrapingState', 'scrapingStatus'], async (result) => {
        if (result.scrapingStatus !== 'running') return;
        const state = result.scrapingState;
        
        // Only proceed if this is the "active" movie we are supposed to scrape
        if (state && state.status === 'active' && location.href.includes(state.movieId)) {
          console.log('Worker active for:', state.movieId);
          await sleep(2000);
          processPage(state);
        } else {
          console.log('Worker inactive or ID mismatch.');
        }
      });
    }

    // --- List Page Logic (Orchestrator) ---
    async function handleListPage() {
        // Check for persisted auto-extraction state
        const storedState = await chrome.storage.local.get(['isAutoExtracting', 'autoExtractTarget']);
        if (storedState.isAutoExtracting && storedState.autoExtractTarget) {
            console.log('Restoring auto-extraction state...');
            startAutoExtraction(storedState.autoExtractTarget);
        }

        // Monitor storage for 'worker_status' = 'done'
        chrome.storage.onChanged.addListener((changes, area) => {
            if (area === 'local' && changes.workerStatus && changes.workerStatus.newValue === 'done') {
                console.log('Worker finished. Cooldown starting...');
                // Worker is done. We are the Orchestrator. We wait, then trigger next.
                // Reset worker status immediately to avoid double triggering
                chrome.storage.local.set({ workerStatus: 'idle' }, () => {
                    processNextInQueue();
                });
            }
        });
    }

    async function processNextInQueue() {
      const result = await chrome.storage.local.get(['batchQueue', 'processedIds', 'scrapingStatus', 'batchConfig', 'sessionProcessedCount', 'lastScrapeTime']);
      if (result.scrapingStatus !== 'running') return;

      const queue = result.batchQueue || [];
      const processed = new Set(result.processedIds || []);
      
      // Batch Configuration (Defaults)
      const config = result.batchConfig || { 
          maxMovies: 1000, 
          delayRange: [30, 60] // seconds between movies
      };
      
      const sessionCount = result.sessionProcessedCount || 0;
      if (sessionCount >= config.maxMovies) {
          reportProgress(`Batch Limit Reached! (${config.maxMovies} movies). Pausing.`);
          chrome.storage.local.set({ scrapingStatus: 'stopped' });
          return;
      }
      
      if (queue.length === 0) {
        reportProgress('All tasks completed!');
        chrome.storage.local.set({ scrapingStatus: 'stopped' });
        return;
      }

      const nextId = queue[0];
      if (processed.has(nextId)) {
        queue.shift();
        await chrome.storage.local.set({ batchQueue: queue });
        processNextInQueue();
        return;
      }

      // --- Anti-Scraping Delay Strategy (Inter-Movie) ---
      const now = Date.now();
      const lastTime = result.lastScrapeTime || 0;
      const minDelay = (config.delayRange[0] || 30) * 1000;
      const maxDelay = (config.delayRange[1] || 60) * 1000;
      
      if (now - lastTime < minDelay && lastTime !== 0) {
          const waitTime = Math.floor(minDelay + Math.random() * (maxDelay - minDelay));
          reportProgress(`Cooling down... Waiting ${Math.round(waitTime/1000)}s before next movie.`);
          await sleep(waitTime);
          
          const freshStatus = await chrome.storage.local.get(['scrapingStatus']);
          if (freshStatus.scrapingStatus !== 'running') return;
      }

      reportProgress(`Opening Next: Movie ID ${nextId}`);
      
      // Setup State for the Worker
      const newState = {
        status: 'active',
        movieId: nextId,
        movieData: { id: nextId },
        maxPages: 5,
        currentPage: 0,
        comments: [] as any[]
      };

      await chrome.storage.local.set({ 
          scrapingState: newState,
          lastScrapeTime: Date.now(),
          workerStatus: 'working' // Signal that a worker is busy
      });
      
      // OPEN IN NEW TAB (Multi-Tab Architecture)
      chrome.runtime.sendMessage({ 
          action: 'openTab', 
          url: `https://movie.douban.com/subject/${nextId}/` 
      });
    }

    function processPage(state: any) {
      if (document.title.includes('登录') || document.querySelector('#captcha_image')) {
        reportProgress('CAPTCHA detected! Pausing...', true);
        chrome.storage.local.set({ scrapingStatus: 'paused' });
        alert('Please solve the captcha and click Resume.');
        return;
      }

      // Extract Details First (if on subject page)
      if (!location.href.includes('/comments')) {
          scrapeDetails(state);
      } else {
          scrapeComments(state);
      }
    }
    
    function scrapeDetails(state: any) {
        const context = document;
        console.log('Scraping details for:', state.movieId);
        
        // --- 1. Basic Info ---
        state.movieData.id = state.movieId; // Use 'id' instead of '_id'
        state.movieData.crawl_time = new Date().toISOString();
        
        state.movieData.title = getText('h1 span[property="v:itemreviewed"]', context) || getText('h1', context);
        state.movieData.rating = parseFloat(getText('strong.rating_num', context) || '0');
        state.movieData.rating_count = parseInt(getText('.rating_people span', context) || '0');
        
        // Helper to get text preserving newlines
        const getFormattedText = (element: Element | null): string => {
            if (!element) return '';
            // Clone to avoid modifying DOM
            const clone = element.cloneNode(true) as HTMLElement;
            // Replace <br> with newlines
            clone.querySelectorAll('br').forEach(br => br.replaceWith('\n'));
            // Remove scripts/styles
            clone.querySelectorAll('script, style').forEach(el => el.remove());
            return clone.textContent || '';
        };

        // Summary: Priority Strategy
        let summary = '';
        
        // 1. Check for Hidden Full Content (e.g. "Unfold")
        const hiddenSummaryEl = document.querySelector('#link-report .all.hidden, #link-report .all');
        if (hiddenSummaryEl) {
            summary = getFormattedText(hiddenSummaryEl);
        }
        
        // 2. Fallback to Standard v:summary
        if (!summary.trim()) {
            const vSummaryEl = document.querySelector('span[property="v:summary"]');
            if (vSummaryEl) {
                summary = getFormattedText(vSummaryEl);
            }
        }
        
        // 3. Last Resort: Container
        if (!summary.trim()) {
            const containerEl = document.querySelector('#link-report');
            if (containerEl) {
                summary = getFormattedText(containerEl);
            }
        }

        // Clean up but preserve structure
        state.movieData.summary = summary
            .replace(/©豆瓣/g, '')
            .split('\n')
            .map(line => line.trim())
            .filter(line => line.length > 0)
            .join('\n'); // Keep paragraphs separated

        
        // --- 2. Info Block Parsing (Structured DOM Traversal) ---
        const info = document.getElementById('info');
        if (info) {
            // Helper: Find label and extract text until next label or br
            const getInfoText = (label: string) => {
                const labels = Array.from(info.querySelectorAll('span.pl'));
                const targetLabel = labels.find(el => (el as HTMLElement).innerText.includes(label));
                
                if (!targetLabel) return '';
                
                let content = '';
                let nextNode = targetLabel.nextSibling;
                
                while (nextNode) {
                    if (nextNode.nodeType === Node.TEXT_NODE) {
                        content += nextNode.textContent;
                    } else if (nextNode.nodeType === Node.ELEMENT_NODE) {
                        const el = nextNode as HTMLElement;
                        if (el.tagName === 'BR' || el.classList.contains('pl')) break;
                        content += el.innerText;
                    }
                    nextNode = nextNode.nextSibling;
                }
                return content.trim();
            };

            // Helper: Split by / and clean
            const splitAndClean = (text: string) => text.split('/').map(s => s.trim()).filter(s => s.length > 0);

            // Directors
            state.movieData.directors = splitAndClean(getInfoText('导演'));
            
            // Writers
            state.movieData.writers = splitAndClean(getInfoText('编剧'));
            
            // Actors (Can be long, check for "attrs" class if plain text fails)
            state.movieData.actors = splitAndClean(getInfoText('主演'));

            // Regions
            state.movieData.regions = splitAndClean(getInfoText('制片国家/地区'));
            
            // Release Dates
            // Douban: 1994-09-10(多伦多电影节) / 1994-10-14(美国) -> Keep full string or simplify? User asked for dates.
            // Let's keep the date part: "1994-09-10"
            const rawDates = splitAndClean(getInfoText('上映日期'));
            state.movieData.release_dates = rawDates.map(d => d.split('(')[0].trim());
            
            // Runtime
            const runtimeText = getInfoText('片长');
            const runtimeMatch = runtimeText.match(/(\d+)/);
            state.movieData.runtime = runtimeMatch ? parseInt(runtimeMatch[1]) : 0;
            
            // Alternate Titles
            state.movieData.alternate_titles = splitAndClean(getInfoText('又名'));
            
            // IMDb ID
            state.movieData.imdb_id = getInfoText('IMDb');
            
            // Genres (using structured data)
            state.movieData.genres = Array.from(info.querySelectorAll('span[property="v:genre"]'))
                                          .map(el => (el as HTMLElement).innerText);
        }

        console.log('Details scraped:', state.movieData);
        reportProgress(`Details scraped for ${state.movieData.title}. Going to comments...`);
        
        // Save state BEFORE navigating
        chrome.storage.local.set({ scrapingState: state }, () => {
            // Add random delay before navigating to comments
            const delay = 3000 + Math.random() * 4000;
            setTimeout(() => {
                // Navigate to comments page
                navigateTo(`https://movie.douban.com/subject/${state.movieId}/comments?status=P`);
            }, delay);
        });
    }

    async function scrapeComments(state: any) {
      // Restore movieData from storage if it was lost
      if (!state.movieData.title || state.movieData.title === 'Unknown') {
          console.warn('Movie metadata missing in comment scrape, using fallback.');
          state.movieData.title = document.title.replace(' 短评', '');
      }

      const commentItems = document.querySelectorAll('.comment-item');
      if (commentItems.length === 0) {
        await sleep(2000);
        if (!document.querySelector('.comment-item')) {
          finishMovie(state);
          return;
        }
      }

      const newComments: any[] = [];
      commentItems.forEach((item) => {
        try {
          const ratingSpan = item.querySelector('.comment-info span.rating');
          const ratingMatch = (ratingSpan?.className || '').match(/allstar(\d+)/);
          const userLink = item.querySelector('.comment-info a');
          const uidMatch = (userLink?.getAttribute('href') || '').match(/\/people\/([^\/]+)/);
          
          // Comment ID (data-cid)
          const cid = item.getAttribute('data-cid') || '';

          newComments.push({
            id: `review_${cid}`, // Use 'id' instead of '_id'
            movie_id: state.movieId, 
            userid: uidMatch ? uidMatch[1] : '', 
            username: getText('.comment-info a', item), 
            date: getText('.comment-time', item).trim(),
            rating: ratingMatch ? parseInt(ratingMatch[1]) / 10 : 0,
            content: getText('.short', item),
            votes: parseInt(getText('.votes', item) || '0'),
            crawl_time: new Date().toISOString()
          });
        } catch (e) {}
      });

      state.comments = state.comments.concat(newComments);
      state.currentPage++;
      reportProgress(`Movie ${state.movieId}: Page ${state.currentPage}/5 (${state.comments.length} total)`);

      const nextBtn = document.querySelector('a.next') as HTMLAnchorElement;
      if (state.currentPage < state.maxPages && nextBtn) {
        chrome.storage.local.set({ scrapingState: state }, () => {
          const delay = 3000 + Math.random() * 4000;
          setTimeout(() => {
            const href = nextBtn.getAttribute('href');
            if (href && !href.startsWith('javascript')) {
              navigateTo(new URL(href, location.href).href);
            } else {
              nextBtn.click();
            }
          }, delay);
        });
      } else {
        finishMovie(state);
      }
    }

    function finishMovie(state: any) {
      state.movieData.comments = state.comments;
      state.movieData.status = 'scraped'; // Mark as fully scraped
      chrome.storage.local.get(['scrapedMovies', 'batchQueue', 'processedIds', 'sessionProcessedCount'], (result) => {
        const movies = result.scrapedMovies || [];
        const queue = result.batchQueue || [];
        const processed = result.processedIds || [];
        const sessionCount = (result.sessionProcessedCount || 0) + 1;
        
        const existingIndex = movies.findIndex((m: any) => m.id === state.movieId);
        
        if (existingIndex > -1) {
            // Merge existing metadata with new details
            const existing = movies[existingIndex];
            movies[existingIndex] = { ...existing, ...state.movieData }; // Update with new scraped details
        } else {
            movies.push(state.movieData);
        }

        const newQueue = queue.filter((id: string) => id !== state.movieId);
        processed.push(state.movieId);

        chrome.storage.local.set({ 
          scrapedMovies: movies,
          batchQueue: newQueue,
          processedIds: processed,
          sessionProcessedCount: sessionCount,
          scrapingState: null,
          workerStatus: 'done' // Signal Orchestrator that we are done
        }, () => {
          reportProgress(`Worker finished ${state.movieId}. Closing tab...`);
          // Close the worker tab after a short delay
          setTimeout(() => {
              chrome.runtime.sendMessage({ action: 'closeTab' });
          }, 1000);
        });
      });
    }

    function startCooldown() {
      let countdown = 30 + Math.floor(Math.random() * 30);
      reportProgress(`Movie done. Cooling down: ${countdown}s...`);
      const timer = setInterval(() => {
        countdown--;
        if (countdown <= 0) {
          clearInterval(timer);
          processNextInQueue();
        } else if (countdown % 5 === 0) {
          reportProgress(`Cooldown: ${countdown}s...`);
        }
        chrome.storage.local.get(['scrapingStatus'], (res) => {
          if (res.scrapingStatus !== 'running') clearInterval(timer);
        });
      }, 1000);
    }
  },
});
