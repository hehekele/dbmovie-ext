var content = (function() {
  "use strict";var __defProp = Object.defineProperty;
var __defNormalProp = (obj, key, value) => key in obj ? __defProp(obj, key, { enumerable: true, configurable: true, writable: true, value }) : obj[key] = value;
var __publicField = (obj, key, value) => __defNormalProp(obj, typeof key !== "symbol" ? key + "" : key, value);

  function defineContentScript(definition2) {
    return definition2;
  }
  const definition = defineContentScript({
    matches: [
      "*://movie.douban.com/*"
    ],
    runAt: "document_idle",
    main() {
      console.log("Douban Scraper Content Script Loaded (v1.3)");
      chrome.runtime.sendMessage({ action: "contentScriptReady" });
      const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
      function getText(selector, context = document) {
        const el = context.querySelector(selector);
        return el ? el.innerText.trim() : "";
      }
      function navigateTo(url) {
        if (!url || url.startsWith("javascript")) return;
        chrome.runtime.sendMessage({ action: "navigate", url });
      }
      function reportProgress(message, isError = false) {
        chrome.runtime.sendMessage({ action: "updateProgress", message, isError });
      }
      if (location.href.includes("subject")) {
        setTimeout(handleMoviePage, 100);
      } else {
        handleListPage();
      }
      chrome.runtime.onMessage.addListener((request, sender, sendResponse) => {
        if (request.action === "startBatch") {
          if (!location.href.includes("subject")) {
            console.log("Starting Batch as Orchestrator...");
            processNextInQueue();
          }
        } else if (request.action === "extractIds") {
          const movies = extractIdsFromPage();
          sendResponse({ ids: movies });
        } else if (request.action === "startAutoExtract") {
          startAutoExtraction(request.targetCount);
          sendResponse({ status: "started" });
        } else if (request.action === "stopAutoExtract") {
          stopAutoExtraction();
          sendResponse({ status: "stopped" });
        }
      });
      let autoExtractInterval = null;
      let autoExtractTarget = 0;
      async function startAutoExtraction(target) {
        if (autoExtractInterval) clearInterval(autoExtractInterval);
        autoExtractTarget = target;
        await chrome.storage.local.set({ isAutoExtracting: true, autoExtractTarget: target });
        chrome.runtime.sendMessage({ action: "autoExtractStatusUpdate", isAutoExtracting: true, targetCount: target });
        console.log(`Starting auto-extraction. Target: ${target}`);
        let counter = document.getElementById("db-scraper-counter");
        if (!counter) {
          counter = document.createElement("div");
          counter.id = "db-scraper-counter";
          counter.style.cssText = "position:fixed; top:10px; right:10px; background:rgba(0,0,0,0.8); color:white; padding:10px; z-index:99999; border-radius:5px; font-size:14px;";
          document.body.appendChild(counter);
        }
        counter.innerText = "Auto-Extract Active. Please Scroll...";
        autoExtractInterval = setInterval(() => {
          const movies = extractIdsFromPage();
          console.log("[Content Script] Extracted movies for auto-extract:", movies.length, movies);
          if (movies.length > 0) {
            chrome.runtime.sendMessage({
              action: "autoExtractData",
              movies
            }, (response) => {
              console.log(`[Content Script] Message response: totalCount=${response == null ? void 0 : response.totalCount}, autoExtractTarget=${autoExtractTarget}`);
              if (response && response.totalCount >= autoExtractTarget) {
                stopAutoExtraction();
                alert(`Target reached! Collected ${response.totalCount} movies.`);
              } else if (response) {
                const counter2 = document.getElementById("db-scraper-counter");
                if (counter2) counter2.innerText = `Collected: ${response.totalCount} / ${autoExtractTarget}
Keep Scrolling...`;
              }
            });
          }
        }, 2e3);
      }
      async function stopAutoExtraction() {
        console.log("[Content Script] stopAutoExtraction called. Current autoExtractTarget:", autoExtractTarget);
        if (autoExtractInterval) {
          clearInterval(autoExtractInterval);
          autoExtractInterval = null;
        }
        await chrome.storage.local.set({ isAutoExtracting: false, autoExtractTarget: 0 });
        chrome.runtime.sendMessage({ action: "autoExtractStatusUpdate", isAutoExtracting: false });
        const counter = document.getElementById("db-scraper-counter");
        if (counter) counter.remove();
        console.log("Auto-extraction stopped.");
      }
      function getCategoryFromPage() {
        console.log("[getCategoryFromPage] Current URL:", location.href);
        const url = new URL(location.href);
        const typeName = url.searchParams.get("type_name");
        if (typeName) {
          const decodedTypeName = decodeURIComponent(typeName);
          console.log("[getCategoryFromPage] Found type_name in URL:", typeName, "Decoded:", decodedTypeName);
          return decodedTypeName;
        }
        if (url.pathname.includes("/tag/")) {
          try {
            const tagCategory = decodeURIComponent(url.pathname.split("/tag/")[1].split("?")[0]);
            console.log("[getCategoryFromPage] Found tag in URL path:", tagCategory);
            return tagCategory;
          } catch (e) {
            console.warn("[getCategoryFromPage] Error decoding tag from URL path:", e);
          }
        }
        const h1 = document.querySelector("h1");
        if (h1) {
          const text = h1.innerText.trim();
          console.log("[getCategoryFromPage] Found H1 text:", text);
          if (text.includes("分类排行榜")) {
            const parts = text.split("-");
            if (parts.length > 1) {
              const h1Category = parts[parts.length - 1].trim();
              console.log("[getCategoryFromPage] Extracted from H1 (分类排行榜):", h1Category);
              return h1Category;
            }
          }
          if (text.includes("Top 250")) {
            console.log("[getCategoryFromPage] Extracted from H1 (Top 250): Top 250");
            return "Top 250";
          }
          if (text.includes("热门电影")) {
            console.log("[getCategoryFromPage] Extracted from H1 (热门电影): 热门电影");
            return "热门电影";
          }
        }
        if (document.title.includes("分类排行榜")) {
          const parts = document.title.split("-");
          if (parts.length > 1) {
            const docTitleCategory = parts[0].replace("豆瓣电影分类排行榜", "").trim();
            console.log("[getCategoryFromPage] Extracted from Document Title (分类排行榜):", docTitleCategory);
            return docTitleCategory;
          }
        }
        if (url.pathname.includes("/chart")) {
          console.log("[getCategoryFromPage] Extracted from URL path (Chart): 排行榜");
          return "排行榜";
        }
        if (url.pathname.includes("/top250")) {
          console.log("[getCategoryFromPage] Extracted from URL path (Top250): Top250");
          return "Top250";
        }
        console.log("[getCategoryFromPage] Final fallback: Unknown");
        return "Unknown";
      }
      function extractIdsFromPage() {
        const category = getCategoryFromPage();
        console.log("[extractIdsFromPage] Category obtained:", category);
        const items = document.querySelectorAll(".movie-content, .item, .pl2, .list-wp, .grid-view .item");
        const movies = [];
        items.forEach((item, index) => {
          try {
            const link = item.querySelector('a[href*="/subject/"]');
            if (!link) return;
            const href = link.getAttribute("href") || "";
            const match = href.match(/subject\/(\d+)/);
            if (!match) return;
            const id = match[1];
            if (movies.find((m) => m.id === id)) return;
            let title = "";
            let rating = 0;
            let cover = "";
            let rank = -1;
            const rankEl = item.querySelector(".rank, em");
            if (rankEl) {
              const rText = rankEl.innerText;
              if (rText) rank = parseInt(rText);
            }
            if (rank === -1 || isNaN(rank)) {
              rank = index + 1;
            }
            const titleSelectors = [
              ".movie-name-text",
              // Typerank specific
              ".title",
              // Standard lists
              "img[alt]",
              // Image alt attribute (very reliable)
              "a[title]"
              // Link title attribute
            ];
            let titleEl = null;
            for (const sel of titleSelectors) {
              titleEl = item.querySelector(sel);
              if (titleEl) {
                if (sel === "img[alt]") title = titleEl.alt;
                else if (sel === "a[title]") title = titleEl.title;
                else title = titleEl.innerText.trim();
                if (title && title !== "") break;
              }
            }
            if (!title) {
              const linkText = link.innerText.trim();
              if (linkText && linkText.length > 0 && !linkText.includes("评价")) {
                title = linkText.split("\n")[0];
              }
            }
            const ratingEl = item.querySelector(".rating_num, .rating-num, .pl");
            if (ratingEl) {
              const r = parseFloat(ratingEl.innerText);
              if (!isNaN(r)) rating = r;
            }
            const imgEl = item.querySelector("img");
            if (imgEl) cover = imgEl.src;
            let genres = [];
            const miscEl = item.querySelector(".movie-misc, .desc, .pl");
            if (miscEl) {
              const text = miscEl.innerText;
              const parts = text.split("/").map((s) => s.trim());
              if (parts.length >= 3) {
                const potentialGenres = parts[parts.length - 1].split(/[\s,]+/).filter((s) => s.length > 0);
                genres = potentialGenres.filter((g) => !/^\d+$/.test(g));
              }
            }
            movies.push({
              id,
              title,
              rating,
              cover,
              source_category: category,
              // The list we are currently on
              genres,
              // Genres extracted from the card text
              rank,
              comments: [],
              status: "listed"
            });
          } catch (e) {
            console.warn("Error extracting item:", e);
          }
        });
        if (movies.length === 0) {
          const links = document.querySelectorAll('a[href*="/subject/"]');
          links.forEach((link) => {
            const href = link.getAttribute("href") || "";
            const match = href.match(/subject\/(\d+)/);
            if (match) {
              const id = match[1];
              if (!movies.find((m) => m.id === id)) {
                movies.push({ id, title: link.innerText.trim() || "Unknown", comments: [], status: "listed" });
              }
            }
          });
        }
        console.log(`[Douban Scraper] Extracted ${movies.length} movies with metadata. IDs:`, movies.map((m) => m.id));
        return movies;
      }
      function handleMoviePage() {
        chrome.storage.local.get(["scrapingState", "scrapingStatus"], async (result2) => {
          if (result2.scrapingStatus !== "running") return;
          const state = result2.scrapingState;
          if (state && state.status === "active" && location.href.includes(state.movieId)) {
            console.log("Worker active for:", state.movieId);
            await sleep(2e3);
            processPage(state);
          } else {
            console.log("Worker inactive or ID mismatch.");
          }
        });
      }
      async function handleListPage() {
        const storedState = await chrome.storage.local.get(["isAutoExtracting", "autoExtractTarget"]);
        if (storedState.isAutoExtracting && storedState.autoExtractTarget) {
          console.log("Restoring auto-extraction state...");
          startAutoExtraction(storedState.autoExtractTarget);
        }
        chrome.storage.onChanged.addListener((changes, area) => {
          if (area === "local" && changes.workerStatus && changes.workerStatus.newValue === "done") {
            console.log("Worker finished. Cooldown starting...");
            chrome.storage.local.set({ workerStatus: "idle" }, () => {
              processNextInQueue();
            });
          }
        });
      }
      async function processNextInQueue() {
        const result2 = await chrome.storage.local.get(["batchQueue", "processedIds", "scrapingStatus", "batchConfig", "sessionProcessedCount", "lastScrapeTime"]);
        if (result2.scrapingStatus !== "running") return;
        const queue = result2.batchQueue || [];
        const processed = new Set(result2.processedIds || []);
        const config = result2.batchConfig || {
          maxMovies: 1e3,
          delayRange: [30, 60]
          // seconds between movies
        };
        const sessionCount = result2.sessionProcessedCount || 0;
        if (sessionCount >= config.maxMovies) {
          reportProgress(`Batch Limit Reached! (${config.maxMovies} movies). Pausing.`);
          chrome.storage.local.set({ scrapingStatus: "stopped" });
          return;
        }
        if (queue.length === 0) {
          reportProgress("All tasks completed!");
          chrome.storage.local.set({ scrapingStatus: "stopped" });
          return;
        }
        const nextId = queue[0];
        if (processed.has(nextId)) {
          queue.shift();
          await chrome.storage.local.set({ batchQueue: queue });
          processNextInQueue();
          return;
        }
        const now = Date.now();
        const lastTime = result2.lastScrapeTime || 0;
        const minDelay = (config.delayRange[0] || 30) * 1e3;
        const maxDelay = (config.delayRange[1] || 60) * 1e3;
        if (now - lastTime < minDelay && lastTime !== 0) {
          const waitTime = Math.floor(minDelay + Math.random() * (maxDelay - minDelay));
          reportProgress(`Cooling down... Waiting ${Math.round(waitTime / 1e3)}s before next movie.`);
          await sleep(waitTime);
          const freshStatus = await chrome.storage.local.get(["scrapingStatus"]);
          if (freshStatus.scrapingStatus !== "running") return;
        }
        reportProgress(`Opening Next: Movie ID ${nextId}`);
        const newState = {
          status: "active",
          movieId: nextId,
          movieData: { id: nextId },
          maxPages: 5,
          currentPage: 0,
          comments: []
        };
        await chrome.storage.local.set({
          scrapingState: newState,
          lastScrapeTime: Date.now(),
          workerStatus: "working"
          // Signal that a worker is busy
        });
        chrome.runtime.sendMessage({
          action: "openTab",
          url: `https://movie.douban.com/subject/${nextId}/`
        });
      }
      function processPage(state) {
        if (document.title.includes("登录") || document.querySelector("#captcha_image")) {
          reportProgress("CAPTCHA detected! Pausing...", true);
          chrome.storage.local.set({ scrapingStatus: "paused" });
          alert("Please solve the captcha and click Resume.");
          return;
        }
        if (!location.href.includes("/comments")) {
          scrapeDetails(state);
        } else {
          scrapeComments(state);
        }
      }
      function scrapeDetails(state) {
        const context = document;
        console.log("Scraping details for:", state.movieId);
        state.movieData.id = state.movieId;
        state.movieData.crawl_time = (/* @__PURE__ */ new Date()).toISOString();
        state.movieData.title = getText('h1 span[property="v:itemreviewed"]', context) || getText("h1", context);
        state.movieData.rating = parseFloat(getText("strong.rating_num", context) || "0");
        state.movieData.rating_count = parseInt(getText(".rating_people span", context) || "0");
        const getFormattedText = (element) => {
          if (!element) return "";
          const clone = element.cloneNode(true);
          clone.querySelectorAll("br").forEach((br) => br.replaceWith("\n"));
          clone.querySelectorAll("script, style").forEach((el) => el.remove());
          return clone.textContent || "";
        };
        let summary = "";
        const hiddenSummaryEl = document.querySelector("#link-report .all.hidden, #link-report .all");
        if (hiddenSummaryEl) {
          summary = getFormattedText(hiddenSummaryEl);
        }
        if (!summary.trim()) {
          const vSummaryEl = document.querySelector('span[property="v:summary"]');
          if (vSummaryEl) {
            summary = getFormattedText(vSummaryEl);
          }
        }
        if (!summary.trim()) {
          const containerEl = document.querySelector("#link-report");
          if (containerEl) {
            summary = getFormattedText(containerEl);
          }
        }
        state.movieData.summary = summary.replace(/©豆瓣/g, "").split("\n").map((line) => line.trim()).filter((line) => line.length > 0).join("\n");
        const info = document.getElementById("info");
        if (info) {
          const getInfoText = (label) => {
            const labels = Array.from(info.querySelectorAll("span.pl"));
            const targetLabel = labels.find((el) => el.innerText.includes(label));
            if (!targetLabel) return "";
            let content2 = "";
            let nextNode = targetLabel.nextSibling;
            while (nextNode) {
              if (nextNode.nodeType === Node.TEXT_NODE) {
                content2 += nextNode.textContent;
              } else if (nextNode.nodeType === Node.ELEMENT_NODE) {
                const el = nextNode;
                if (el.tagName === "BR" || el.classList.contains("pl")) break;
                content2 += el.innerText;
              }
              nextNode = nextNode.nextSibling;
            }
            return content2.trim();
          };
          const splitAndClean = (text) => text.split("/").map((s) => s.trim()).filter((s) => s.length > 0);
          state.movieData.directors = splitAndClean(getInfoText("导演"));
          state.movieData.writers = splitAndClean(getInfoText("编剧"));
          state.movieData.actors = splitAndClean(getInfoText("主演"));
          state.movieData.regions = splitAndClean(getInfoText("制片国家/地区"));
          const rawDates = splitAndClean(getInfoText("上映日期"));
          state.movieData.release_dates = rawDates.map((d) => d.split("(")[0].trim());
          const runtimeText = getInfoText("片长");
          const runtimeMatch = runtimeText.match(/(\d+)/);
          state.movieData.runtime = runtimeMatch ? parseInt(runtimeMatch[1]) : 0;
          state.movieData.alternate_titles = splitAndClean(getInfoText("又名"));
          state.movieData.imdb_id = getInfoText("IMDb");
          state.movieData.genres = Array.from(info.querySelectorAll('span[property="v:genre"]')).map((el) => el.innerText);
        }
        console.log("Details scraped:", state.movieData);
        reportProgress(`Details scraped for ${state.movieData.title}. Going to comments...`);
        chrome.storage.local.set({ scrapingState: state }, () => {
          const delay = 3e3 + Math.random() * 4e3;
          setTimeout(() => {
            navigateTo(`https://movie.douban.com/subject/${state.movieId}/comments?status=P`);
          }, delay);
        });
      }
      async function scrapeComments(state) {
        if (!state.movieData.title || state.movieData.title === "Unknown") {
          console.warn("Movie metadata missing in comment scrape, using fallback.");
          state.movieData.title = document.title.replace(" 短评", "");
        }
        const commentItems = document.querySelectorAll(".comment-item");
        if (commentItems.length === 0) {
          await sleep(2e3);
          if (!document.querySelector(".comment-item")) {
            finishMovie(state);
            return;
          }
        }
        const newComments = [];
        commentItems.forEach((item) => {
          try {
            const ratingSpan = item.querySelector(".comment-info span.rating");
            const ratingMatch = ((ratingSpan == null ? void 0 : ratingSpan.className) || "").match(/allstar(\d+)/);
            const userLink = item.querySelector(".comment-info a");
            const uidMatch = ((userLink == null ? void 0 : userLink.getAttribute("href")) || "").match(/\/people\/([^\/]+)/);
            const cid = item.getAttribute("data-cid") || "";
            newComments.push({
              id: `review_${cid}`,
              // Use 'id' instead of '_id'
              movie_id: state.movieId,
              userid: uidMatch ? uidMatch[1] : "",
              username: getText(".comment-info a", item),
              date: getText(".comment-time", item).trim(),
              rating: ratingMatch ? parseInt(ratingMatch[1]) / 10 : 0,
              content: getText(".short", item),
              votes: parseInt(getText(".votes", item) || "0"),
              crawl_time: (/* @__PURE__ */ new Date()).toISOString()
            });
          } catch (e) {
          }
        });
        state.comments = state.comments.concat(newComments);
        state.currentPage++;
        reportProgress(`Movie ${state.movieId}: Page ${state.currentPage}/5 (${state.comments.length} total)`);
        const nextBtn = document.querySelector("a.next");
        if (state.currentPage < state.maxPages && nextBtn) {
          chrome.storage.local.set({ scrapingState: state }, () => {
            const delay = 3e3 + Math.random() * 4e3;
            setTimeout(() => {
              const href = nextBtn.getAttribute("href");
              if (href && !href.startsWith("javascript")) {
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
      function finishMovie(state) {
        state.movieData.comments = state.comments;
        state.movieData.status = "scraped";
        chrome.storage.local.get(["scrapedMovies", "batchQueue", "processedIds", "sessionProcessedCount"], (result2) => {
          const movies = result2.scrapedMovies || [];
          const queue = result2.batchQueue || [];
          const processed = result2.processedIds || [];
          const sessionCount = (result2.sessionProcessedCount || 0) + 1;
          const existingIndex = movies.findIndex((m) => m.id === state.movieId);
          if (existingIndex > -1) {
            const existing = movies[existingIndex];
            movies[existingIndex] = { ...existing, ...state.movieData };
          } else {
            movies.push(state.movieData);
          }
          const newQueue = queue.filter((id) => id !== state.movieId);
          processed.push(state.movieId);
          chrome.storage.local.set({
            scrapedMovies: movies,
            batchQueue: newQueue,
            processedIds: processed,
            sessionProcessedCount: sessionCount,
            scrapingState: null,
            workerStatus: "done"
            // Signal Orchestrator that we are done
          }, () => {
            reportProgress(`Worker finished ${state.movieId}. Closing tab...`);
            setTimeout(() => {
              chrome.runtime.sendMessage({ action: "closeTab" });
            }, 1e3);
          });
        });
      }
    }
  });
  content;
  function getDefaultExportFromCjs(x) {
    return x && x.__esModule && Object.prototype.hasOwnProperty.call(x, "default") ? x["default"] : x;
  }
  var browserPolyfill$1 = { exports: {} };
  var browserPolyfill = browserPolyfill$1.exports;
  var hasRequiredBrowserPolyfill;
  function requireBrowserPolyfill() {
    if (hasRequiredBrowserPolyfill) return browserPolyfill$1.exports;
    hasRequiredBrowserPolyfill = 1;
    (function(module, exports$1) {
      (function(global, factory) {
        {
          factory(module);
        }
      })(typeof globalThis !== "undefined" ? globalThis : typeof self !== "undefined" ? self : browserPolyfill, function(module2) {
        if (!(globalThis.chrome && globalThis.chrome.runtime && globalThis.chrome.runtime.id)) {
          throw new Error("This script should only be loaded in a browser extension.");
        }
        if (!(globalThis.browser && globalThis.browser.runtime && globalThis.browser.runtime.id)) {
          const CHROME_SEND_MESSAGE_CALLBACK_NO_RESPONSE_MESSAGE = "The message port closed before a response was received.";
          const wrapAPIs = (extensionAPIs) => {
            const apiMetadata = {
              "alarms": {
                "clear": {
                  "minArgs": 0,
                  "maxArgs": 1
                },
                "clearAll": {
                  "minArgs": 0,
                  "maxArgs": 0
                },
                "get": {
                  "minArgs": 0,
                  "maxArgs": 1
                },
                "getAll": {
                  "minArgs": 0,
                  "maxArgs": 0
                }
              },
              "bookmarks": {
                "create": {
                  "minArgs": 1,
                  "maxArgs": 1
                },
                "get": {
                  "minArgs": 1,
                  "maxArgs": 1
                },
                "getChildren": {
                  "minArgs": 1,
                  "maxArgs": 1
                },
                "getRecent": {
                  "minArgs": 1,
                  "maxArgs": 1
                },
                "getSubTree": {
                  "minArgs": 1,
                  "maxArgs": 1
                },
                "getTree": {
                  "minArgs": 0,
                  "maxArgs": 0
                },
                "move": {
                  "minArgs": 2,
                  "maxArgs": 2
                },
                "remove": {
                  "minArgs": 1,
                  "maxArgs": 1
                },
                "removeTree": {
                  "minArgs": 1,
                  "maxArgs": 1
                },
                "search": {
                  "minArgs": 1,
                  "maxArgs": 1
                },
                "update": {
                  "minArgs": 2,
                  "maxArgs": 2
                }
              },
              "browserAction": {
                "disable": {
                  "minArgs": 0,
                  "maxArgs": 1,
                  "fallbackToNoCallback": true
                },
                "enable": {
                  "minArgs": 0,
                  "maxArgs": 1,
                  "fallbackToNoCallback": true
                },
                "getBadgeBackgroundColor": {
                  "minArgs": 1,
                  "maxArgs": 1
                },
                "getBadgeText": {
                  "minArgs": 1,
                  "maxArgs": 1
                },
                "getPopup": {
                  "minArgs": 1,
                  "maxArgs": 1
                },
                "getTitle": {
                  "minArgs": 1,
                  "maxArgs": 1
                },
                "openPopup": {
                  "minArgs": 0,
                  "maxArgs": 0
                },
                "setBadgeBackgroundColor": {
                  "minArgs": 1,
                  "maxArgs": 1,
                  "fallbackToNoCallback": true
                },
                "setBadgeText": {
                  "minArgs": 1,
                  "maxArgs": 1,
                  "fallbackToNoCallback": true
                },
                "setIcon": {
                  "minArgs": 1,
                  "maxArgs": 1
                },
                "setPopup": {
                  "minArgs": 1,
                  "maxArgs": 1,
                  "fallbackToNoCallback": true
                },
                "setTitle": {
                  "minArgs": 1,
                  "maxArgs": 1,
                  "fallbackToNoCallback": true
                }
              },
              "browsingData": {
                "remove": {
                  "minArgs": 2,
                  "maxArgs": 2
                },
                "removeCache": {
                  "minArgs": 1,
                  "maxArgs": 1
                },
                "removeCookies": {
                  "minArgs": 1,
                  "maxArgs": 1
                },
                "removeDownloads": {
                  "minArgs": 1,
                  "maxArgs": 1
                },
                "removeFormData": {
                  "minArgs": 1,
                  "maxArgs": 1
                },
                "removeHistory": {
                  "minArgs": 1,
                  "maxArgs": 1
                },
                "removeLocalStorage": {
                  "minArgs": 1,
                  "maxArgs": 1
                },
                "removePasswords": {
                  "minArgs": 1,
                  "maxArgs": 1
                },
                "removePluginData": {
                  "minArgs": 1,
                  "maxArgs": 1
                },
                "settings": {
                  "minArgs": 0,
                  "maxArgs": 0
                }
              },
              "commands": {
                "getAll": {
                  "minArgs": 0,
                  "maxArgs": 0
                }
              },
              "contextMenus": {
                "remove": {
                  "minArgs": 1,
                  "maxArgs": 1
                },
                "removeAll": {
                  "minArgs": 0,
                  "maxArgs": 0
                },
                "update": {
                  "minArgs": 2,
                  "maxArgs": 2
                }
              },
              "cookies": {
                "get": {
                  "minArgs": 1,
                  "maxArgs": 1
                },
                "getAll": {
                  "minArgs": 1,
                  "maxArgs": 1
                },
                "getAllCookieStores": {
                  "minArgs": 0,
                  "maxArgs": 0
                },
                "remove": {
                  "minArgs": 1,
                  "maxArgs": 1
                },
                "set": {
                  "minArgs": 1,
                  "maxArgs": 1
                }
              },
              "devtools": {
                "inspectedWindow": {
                  "eval": {
                    "minArgs": 1,
                    "maxArgs": 2,
                    "singleCallbackArg": false
                  }
                },
                "panels": {
                  "create": {
                    "minArgs": 3,
                    "maxArgs": 3,
                    "singleCallbackArg": true
                  },
                  "elements": {
                    "createSidebarPane": {
                      "minArgs": 1,
                      "maxArgs": 1
                    }
                  }
                }
              },
              "downloads": {
                "cancel": {
                  "minArgs": 1,
                  "maxArgs": 1
                },
                "download": {
                  "minArgs": 1,
                  "maxArgs": 1
                },
                "erase": {
                  "minArgs": 1,
                  "maxArgs": 1
                },
                "getFileIcon": {
                  "minArgs": 1,
                  "maxArgs": 2
                },
                "open": {
                  "minArgs": 1,
                  "maxArgs": 1,
                  "fallbackToNoCallback": true
                },
                "pause": {
                  "minArgs": 1,
                  "maxArgs": 1
                },
                "removeFile": {
                  "minArgs": 1,
                  "maxArgs": 1
                },
                "resume": {
                  "minArgs": 1,
                  "maxArgs": 1
                },
                "search": {
                  "minArgs": 1,
                  "maxArgs": 1
                },
                "show": {
                  "minArgs": 1,
                  "maxArgs": 1,
                  "fallbackToNoCallback": true
                }
              },
              "extension": {
                "isAllowedFileSchemeAccess": {
                  "minArgs": 0,
                  "maxArgs": 0
                },
                "isAllowedIncognitoAccess": {
                  "minArgs": 0,
                  "maxArgs": 0
                }
              },
              "history": {
                "addUrl": {
                  "minArgs": 1,
                  "maxArgs": 1
                },
                "deleteAll": {
                  "minArgs": 0,
                  "maxArgs": 0
                },
                "deleteRange": {
                  "minArgs": 1,
                  "maxArgs": 1
                },
                "deleteUrl": {
                  "minArgs": 1,
                  "maxArgs": 1
                },
                "getVisits": {
                  "minArgs": 1,
                  "maxArgs": 1
                },
                "search": {
                  "minArgs": 1,
                  "maxArgs": 1
                }
              },
              "i18n": {
                "detectLanguage": {
                  "minArgs": 1,
                  "maxArgs": 1
                },
                "getAcceptLanguages": {
                  "minArgs": 0,
                  "maxArgs": 0
                }
              },
              "identity": {
                "launchWebAuthFlow": {
                  "minArgs": 1,
                  "maxArgs": 1
                }
              },
              "idle": {
                "queryState": {
                  "minArgs": 1,
                  "maxArgs": 1
                }
              },
              "management": {
                "get": {
                  "minArgs": 1,
                  "maxArgs": 1
                },
                "getAll": {
                  "minArgs": 0,
                  "maxArgs": 0
                },
                "getSelf": {
                  "minArgs": 0,
                  "maxArgs": 0
                },
                "setEnabled": {
                  "minArgs": 2,
                  "maxArgs": 2
                },
                "uninstallSelf": {
                  "minArgs": 0,
                  "maxArgs": 1
                }
              },
              "notifications": {
                "clear": {
                  "minArgs": 1,
                  "maxArgs": 1
                },
                "create": {
                  "minArgs": 1,
                  "maxArgs": 2
                },
                "getAll": {
                  "minArgs": 0,
                  "maxArgs": 0
                },
                "getPermissionLevel": {
                  "minArgs": 0,
                  "maxArgs": 0
                },
                "update": {
                  "minArgs": 2,
                  "maxArgs": 2
                }
              },
              "pageAction": {
                "getPopup": {
                  "minArgs": 1,
                  "maxArgs": 1
                },
                "getTitle": {
                  "minArgs": 1,
                  "maxArgs": 1
                },
                "hide": {
                  "minArgs": 1,
                  "maxArgs": 1,
                  "fallbackToNoCallback": true
                },
                "setIcon": {
                  "minArgs": 1,
                  "maxArgs": 1
                },
                "setPopup": {
                  "minArgs": 1,
                  "maxArgs": 1,
                  "fallbackToNoCallback": true
                },
                "setTitle": {
                  "minArgs": 1,
                  "maxArgs": 1,
                  "fallbackToNoCallback": true
                },
                "show": {
                  "minArgs": 1,
                  "maxArgs": 1,
                  "fallbackToNoCallback": true
                }
              },
              "permissions": {
                "contains": {
                  "minArgs": 1,
                  "maxArgs": 1
                },
                "getAll": {
                  "minArgs": 0,
                  "maxArgs": 0
                },
                "remove": {
                  "minArgs": 1,
                  "maxArgs": 1
                },
                "request": {
                  "minArgs": 1,
                  "maxArgs": 1
                }
              },
              "runtime": {
                "getBackgroundPage": {
                  "minArgs": 0,
                  "maxArgs": 0
                },
                "getPlatformInfo": {
                  "minArgs": 0,
                  "maxArgs": 0
                },
                "openOptionsPage": {
                  "minArgs": 0,
                  "maxArgs": 0
                },
                "requestUpdateCheck": {
                  "minArgs": 0,
                  "maxArgs": 0
                },
                "sendMessage": {
                  "minArgs": 1,
                  "maxArgs": 3
                },
                "sendNativeMessage": {
                  "minArgs": 2,
                  "maxArgs": 2
                },
                "setUninstallURL": {
                  "minArgs": 1,
                  "maxArgs": 1
                }
              },
              "sessions": {
                "getDevices": {
                  "minArgs": 0,
                  "maxArgs": 1
                },
                "getRecentlyClosed": {
                  "minArgs": 0,
                  "maxArgs": 1
                },
                "restore": {
                  "minArgs": 0,
                  "maxArgs": 1
                }
              },
              "storage": {
                "local": {
                  "clear": {
                    "minArgs": 0,
                    "maxArgs": 0
                  },
                  "get": {
                    "minArgs": 0,
                    "maxArgs": 1
                  },
                  "getBytesInUse": {
                    "minArgs": 0,
                    "maxArgs": 1
                  },
                  "remove": {
                    "minArgs": 1,
                    "maxArgs": 1
                  },
                  "set": {
                    "minArgs": 1,
                    "maxArgs": 1
                  }
                },
                "managed": {
                  "get": {
                    "minArgs": 0,
                    "maxArgs": 1
                  },
                  "getBytesInUse": {
                    "minArgs": 0,
                    "maxArgs": 1
                  }
                },
                "sync": {
                  "clear": {
                    "minArgs": 0,
                    "maxArgs": 0
                  },
                  "get": {
                    "minArgs": 0,
                    "maxArgs": 1
                  },
                  "getBytesInUse": {
                    "minArgs": 0,
                    "maxArgs": 1
                  },
                  "remove": {
                    "minArgs": 1,
                    "maxArgs": 1
                  },
                  "set": {
                    "minArgs": 1,
                    "maxArgs": 1
                  }
                }
              },
              "tabs": {
                "captureVisibleTab": {
                  "minArgs": 0,
                  "maxArgs": 2
                },
                "create": {
                  "minArgs": 1,
                  "maxArgs": 1
                },
                "detectLanguage": {
                  "minArgs": 0,
                  "maxArgs": 1
                },
                "discard": {
                  "minArgs": 0,
                  "maxArgs": 1
                },
                "duplicate": {
                  "minArgs": 1,
                  "maxArgs": 1
                },
                "executeScript": {
                  "minArgs": 1,
                  "maxArgs": 2
                },
                "get": {
                  "minArgs": 1,
                  "maxArgs": 1
                },
                "getCurrent": {
                  "minArgs": 0,
                  "maxArgs": 0
                },
                "getZoom": {
                  "minArgs": 0,
                  "maxArgs": 1
                },
                "getZoomSettings": {
                  "minArgs": 0,
                  "maxArgs": 1
                },
                "goBack": {
                  "minArgs": 0,
                  "maxArgs": 1
                },
                "goForward": {
                  "minArgs": 0,
                  "maxArgs": 1
                },
                "highlight": {
                  "minArgs": 1,
                  "maxArgs": 1
                },
                "insertCSS": {
                  "minArgs": 1,
                  "maxArgs": 2
                },
                "move": {
                  "minArgs": 2,
                  "maxArgs": 2
                },
                "query": {
                  "minArgs": 1,
                  "maxArgs": 1
                },
                "reload": {
                  "minArgs": 0,
                  "maxArgs": 2
                },
                "remove": {
                  "minArgs": 1,
                  "maxArgs": 1
                },
                "removeCSS": {
                  "minArgs": 1,
                  "maxArgs": 2
                },
                "sendMessage": {
                  "minArgs": 2,
                  "maxArgs": 3
                },
                "setZoom": {
                  "minArgs": 1,
                  "maxArgs": 2
                },
                "setZoomSettings": {
                  "minArgs": 1,
                  "maxArgs": 2
                },
                "update": {
                  "minArgs": 1,
                  "maxArgs": 2
                }
              },
              "topSites": {
                "get": {
                  "minArgs": 0,
                  "maxArgs": 0
                }
              },
              "webNavigation": {
                "getAllFrames": {
                  "minArgs": 1,
                  "maxArgs": 1
                },
                "getFrame": {
                  "minArgs": 1,
                  "maxArgs": 1
                }
              },
              "webRequest": {
                "handlerBehaviorChanged": {
                  "minArgs": 0,
                  "maxArgs": 0
                }
              },
              "windows": {
                "create": {
                  "minArgs": 0,
                  "maxArgs": 1
                },
                "get": {
                  "minArgs": 1,
                  "maxArgs": 2
                },
                "getAll": {
                  "minArgs": 0,
                  "maxArgs": 1
                },
                "getCurrent": {
                  "minArgs": 0,
                  "maxArgs": 1
                },
                "getLastFocused": {
                  "minArgs": 0,
                  "maxArgs": 1
                },
                "remove": {
                  "minArgs": 1,
                  "maxArgs": 1
                },
                "update": {
                  "minArgs": 2,
                  "maxArgs": 2
                }
              }
            };
            if (Object.keys(apiMetadata).length === 0) {
              throw new Error("api-metadata.json has not been included in browser-polyfill");
            }
            class DefaultWeakMap extends WeakMap {
              constructor(createItem, items = void 0) {
                super(items);
                this.createItem = createItem;
              }
              get(key) {
                if (!this.has(key)) {
                  this.set(key, this.createItem(key));
                }
                return super.get(key);
              }
            }
            const isThenable = (value) => {
              return value && typeof value === "object" && typeof value.then === "function";
            };
            const makeCallback = (promise, metadata) => {
              return (...callbackArgs) => {
                if (extensionAPIs.runtime.lastError) {
                  promise.reject(new Error(extensionAPIs.runtime.lastError.message));
                } else if (metadata.singleCallbackArg || callbackArgs.length <= 1 && metadata.singleCallbackArg !== false) {
                  promise.resolve(callbackArgs[0]);
                } else {
                  promise.resolve(callbackArgs);
                }
              };
            };
            const pluralizeArguments = (numArgs) => numArgs == 1 ? "argument" : "arguments";
            const wrapAsyncFunction = (name, metadata) => {
              return function asyncFunctionWrapper(target, ...args) {
                if (args.length < metadata.minArgs) {
                  throw new Error(`Expected at least ${metadata.minArgs} ${pluralizeArguments(metadata.minArgs)} for ${name}(), got ${args.length}`);
                }
                if (args.length > metadata.maxArgs) {
                  throw new Error(`Expected at most ${metadata.maxArgs} ${pluralizeArguments(metadata.maxArgs)} for ${name}(), got ${args.length}`);
                }
                return new Promise((resolve, reject) => {
                  if (metadata.fallbackToNoCallback) {
                    try {
                      target[name](...args, makeCallback({
                        resolve,
                        reject
                      }, metadata));
                    } catch (cbError) {
                      console.warn(`${name} API method doesn't seem to support the callback parameter, falling back to call it without a callback: `, cbError);
                      target[name](...args);
                      metadata.fallbackToNoCallback = false;
                      metadata.noCallback = true;
                      resolve();
                    }
                  } else if (metadata.noCallback) {
                    target[name](...args);
                    resolve();
                  } else {
                    target[name](...args, makeCallback({
                      resolve,
                      reject
                    }, metadata));
                  }
                });
              };
            };
            const wrapMethod = (target, method, wrapper) => {
              return new Proxy(method, {
                apply(targetMethod, thisObj, args) {
                  return wrapper.call(thisObj, target, ...args);
                }
              });
            };
            let hasOwnProperty = Function.call.bind(Object.prototype.hasOwnProperty);
            const wrapObject = (target, wrappers = {}, metadata = {}) => {
              let cache = /* @__PURE__ */ Object.create(null);
              let handlers = {
                has(proxyTarget2, prop) {
                  return prop in target || prop in cache;
                },
                get(proxyTarget2, prop, receiver) {
                  if (prop in cache) {
                    return cache[prop];
                  }
                  if (!(prop in target)) {
                    return void 0;
                  }
                  let value = target[prop];
                  if (typeof value === "function") {
                    if (typeof wrappers[prop] === "function") {
                      value = wrapMethod(target, target[prop], wrappers[prop]);
                    } else if (hasOwnProperty(metadata, prop)) {
                      let wrapper = wrapAsyncFunction(prop, metadata[prop]);
                      value = wrapMethod(target, target[prop], wrapper);
                    } else {
                      value = value.bind(target);
                    }
                  } else if (typeof value === "object" && value !== null && (hasOwnProperty(wrappers, prop) || hasOwnProperty(metadata, prop))) {
                    value = wrapObject(value, wrappers[prop], metadata[prop]);
                  } else if (hasOwnProperty(metadata, "*")) {
                    value = wrapObject(value, wrappers[prop], metadata["*"]);
                  } else {
                    Object.defineProperty(cache, prop, {
                      configurable: true,
                      enumerable: true,
                      get() {
                        return target[prop];
                      },
                      set(value2) {
                        target[prop] = value2;
                      }
                    });
                    return value;
                  }
                  cache[prop] = value;
                  return value;
                },
                set(proxyTarget2, prop, value, receiver) {
                  if (prop in cache) {
                    cache[prop] = value;
                  } else {
                    target[prop] = value;
                  }
                  return true;
                },
                defineProperty(proxyTarget2, prop, desc) {
                  return Reflect.defineProperty(cache, prop, desc);
                },
                deleteProperty(proxyTarget2, prop) {
                  return Reflect.deleteProperty(cache, prop);
                }
              };
              let proxyTarget = Object.create(target);
              return new Proxy(proxyTarget, handlers);
            };
            const wrapEvent = (wrapperMap) => ({
              addListener(target, listener, ...args) {
                target.addListener(wrapperMap.get(listener), ...args);
              },
              hasListener(target, listener) {
                return target.hasListener(wrapperMap.get(listener));
              },
              removeListener(target, listener) {
                target.removeListener(wrapperMap.get(listener));
              }
            });
            const onRequestFinishedWrappers = new DefaultWeakMap((listener) => {
              if (typeof listener !== "function") {
                return listener;
              }
              return function onRequestFinished(req) {
                const wrappedReq = wrapObject(req, {}, {
                  getContent: {
                    minArgs: 0,
                    maxArgs: 0
                  }
                });
                listener(wrappedReq);
              };
            });
            const onMessageWrappers = new DefaultWeakMap((listener) => {
              if (typeof listener !== "function") {
                return listener;
              }
              return function onMessage(message, sender, sendResponse) {
                let didCallSendResponse = false;
                let wrappedSendResponse;
                let sendResponsePromise = new Promise((resolve) => {
                  wrappedSendResponse = function(response) {
                    didCallSendResponse = true;
                    resolve(response);
                  };
                });
                let result2;
                try {
                  result2 = listener(message, sender, wrappedSendResponse);
                } catch (err) {
                  result2 = Promise.reject(err);
                }
                const isResultThenable = result2 !== true && isThenable(result2);
                if (result2 !== true && !isResultThenable && !didCallSendResponse) {
                  return false;
                }
                const sendPromisedResult = (promise) => {
                  promise.then((msg) => {
                    sendResponse(msg);
                  }, (error) => {
                    let message2;
                    if (error && (error instanceof Error || typeof error.message === "string")) {
                      message2 = error.message;
                    } else {
                      message2 = "An unexpected error occurred";
                    }
                    sendResponse({
                      __mozWebExtensionPolyfillReject__: true,
                      message: message2
                    });
                  }).catch((err) => {
                    console.error("Failed to send onMessage rejected reply", err);
                  });
                };
                if (isResultThenable) {
                  sendPromisedResult(result2);
                } else {
                  sendPromisedResult(sendResponsePromise);
                }
                return true;
              };
            });
            const wrappedSendMessageCallback = ({
              reject,
              resolve
            }, reply) => {
              if (extensionAPIs.runtime.lastError) {
                if (extensionAPIs.runtime.lastError.message === CHROME_SEND_MESSAGE_CALLBACK_NO_RESPONSE_MESSAGE) {
                  resolve();
                } else {
                  reject(new Error(extensionAPIs.runtime.lastError.message));
                }
              } else if (reply && reply.__mozWebExtensionPolyfillReject__) {
                reject(new Error(reply.message));
              } else {
                resolve(reply);
              }
            };
            const wrappedSendMessage = (name, metadata, apiNamespaceObj, ...args) => {
              if (args.length < metadata.minArgs) {
                throw new Error(`Expected at least ${metadata.minArgs} ${pluralizeArguments(metadata.minArgs)} for ${name}(), got ${args.length}`);
              }
              if (args.length > metadata.maxArgs) {
                throw new Error(`Expected at most ${metadata.maxArgs} ${pluralizeArguments(metadata.maxArgs)} for ${name}(), got ${args.length}`);
              }
              return new Promise((resolve, reject) => {
                const wrappedCb = wrappedSendMessageCallback.bind(null, {
                  resolve,
                  reject
                });
                args.push(wrappedCb);
                apiNamespaceObj.sendMessage(...args);
              });
            };
            const staticWrappers = {
              devtools: {
                network: {
                  onRequestFinished: wrapEvent(onRequestFinishedWrappers)
                }
              },
              runtime: {
                onMessage: wrapEvent(onMessageWrappers),
                onMessageExternal: wrapEvent(onMessageWrappers),
                sendMessage: wrappedSendMessage.bind(null, "sendMessage", {
                  minArgs: 1,
                  maxArgs: 3
                })
              },
              tabs: {
                sendMessage: wrappedSendMessage.bind(null, "sendMessage", {
                  minArgs: 2,
                  maxArgs: 3
                })
              }
            };
            const settingMetadata = {
              clear: {
                minArgs: 1,
                maxArgs: 1
              },
              get: {
                minArgs: 1,
                maxArgs: 1
              },
              set: {
                minArgs: 1,
                maxArgs: 1
              }
            };
            apiMetadata.privacy = {
              network: {
                "*": settingMetadata
              },
              services: {
                "*": settingMetadata
              },
              websites: {
                "*": settingMetadata
              }
            };
            return wrapObject(extensionAPIs, staticWrappers, apiMetadata);
          };
          module2.exports = wrapAPIs(chrome);
        } else {
          module2.exports = globalThis.browser;
        }
      });
    })(browserPolyfill$1);
    return browserPolyfill$1.exports;
  }
  var browserPolyfillExports = requireBrowserPolyfill();
  const originalBrowser = /* @__PURE__ */ getDefaultExportFromCjs(browserPolyfillExports);
  const browser = originalBrowser;
  function print$1(method, ...args) {
    if (typeof args[0] === "string") {
      const message = args.shift();
      method(`[wxt] ${message}`, ...args);
    } else {
      method("[wxt]", ...args);
    }
  }
  const logger$1 = {
    debug: (...args) => print$1(console.debug, ...args),
    log: (...args) => print$1(console.log, ...args),
    warn: (...args) => print$1(console.warn, ...args),
    error: (...args) => print$1(console.error, ...args)
  };
  const _WxtLocationChangeEvent = class _WxtLocationChangeEvent extends Event {
    constructor(newUrl, oldUrl) {
      super(_WxtLocationChangeEvent.EVENT_NAME, {});
      this.newUrl = newUrl;
      this.oldUrl = oldUrl;
    }
  };
  __publicField(_WxtLocationChangeEvent, "EVENT_NAME", getUniqueEventName("wxt:locationchange"));
  let WxtLocationChangeEvent = _WxtLocationChangeEvent;
  function getUniqueEventName(eventName) {
    var _a;
    return `${(_a = browser == null ? void 0 : browser.runtime) == null ? void 0 : _a.id}:${"content"}:${eventName}`;
  }
  function createLocationWatcher(ctx) {
    let interval;
    let oldUrl;
    return {
      /**
       * Ensure the location watcher is actively looking for URL changes. If it's already watching,
       * this is a noop.
       */
      run() {
        if (interval != null) return;
        oldUrl = new URL(location.href);
        interval = ctx.setInterval(() => {
          let newUrl = new URL(location.href);
          if (newUrl.href !== oldUrl.href) {
            window.dispatchEvent(new WxtLocationChangeEvent(newUrl, oldUrl));
            oldUrl = newUrl;
          }
        }, 1e3);
      }
    };
  }
  const _ContentScriptContext = class _ContentScriptContext {
    constructor(contentScriptName, options) {
      __publicField(this, "isTopFrame", window.self === window.top);
      __publicField(this, "abortController");
      __publicField(this, "locationWatcher", createLocationWatcher(this));
      __publicField(this, "receivedMessageIds", /* @__PURE__ */ new Set());
      this.contentScriptName = contentScriptName;
      this.options = options;
      this.abortController = new AbortController();
      if (this.isTopFrame) {
        this.listenForNewerScripts({ ignoreFirstEvent: true });
        this.stopOldScripts();
      } else {
        this.listenForNewerScripts();
      }
    }
    get signal() {
      return this.abortController.signal;
    }
    abort(reason) {
      return this.abortController.abort(reason);
    }
    get isInvalid() {
      if (browser.runtime.id == null) {
        this.notifyInvalidated();
      }
      return this.signal.aborted;
    }
    get isValid() {
      return !this.isInvalid;
    }
    /**
     * Add a listener that is called when the content script's context is invalidated.
     *
     * @returns A function to remove the listener.
     *
     * @example
     * browser.runtime.onMessage.addListener(cb);
     * const removeInvalidatedListener = ctx.onInvalidated(() => {
     *   browser.runtime.onMessage.removeListener(cb);
     * })
     * // ...
     * removeInvalidatedListener();
     */
    onInvalidated(cb) {
      this.signal.addEventListener("abort", cb);
      return () => this.signal.removeEventListener("abort", cb);
    }
    /**
     * Return a promise that never resolves. Useful if you have an async function that shouldn't run
     * after the context is expired.
     *
     * @example
     * const getValueFromStorage = async () => {
     *   if (ctx.isInvalid) return ctx.block();
     *
     *   // ...
     * }
     */
    block() {
      return new Promise(() => {
      });
    }
    /**
     * Wrapper around `window.setInterval` that automatically clears the interval when invalidated.
     */
    setInterval(handler, timeout) {
      const id = setInterval(() => {
        if (this.isValid) handler();
      }, timeout);
      this.onInvalidated(() => clearInterval(id));
      return id;
    }
    /**
     * Wrapper around `window.setTimeout` that automatically clears the interval when invalidated.
     */
    setTimeout(handler, timeout) {
      const id = setTimeout(() => {
        if (this.isValid) handler();
      }, timeout);
      this.onInvalidated(() => clearTimeout(id));
      return id;
    }
    /**
     * Wrapper around `window.requestAnimationFrame` that automatically cancels the request when
     * invalidated.
     */
    requestAnimationFrame(callback) {
      const id = requestAnimationFrame((...args) => {
        if (this.isValid) callback(...args);
      });
      this.onInvalidated(() => cancelAnimationFrame(id));
      return id;
    }
    /**
     * Wrapper around `window.requestIdleCallback` that automatically cancels the request when
     * invalidated.
     */
    requestIdleCallback(callback, options) {
      const id = requestIdleCallback((...args) => {
        if (!this.signal.aborted) callback(...args);
      }, options);
      this.onInvalidated(() => cancelIdleCallback(id));
      return id;
    }
    addEventListener(target, type, handler, options) {
      var _a;
      if (type === "wxt:locationchange") {
        if (this.isValid) this.locationWatcher.run();
      }
      (_a = target.addEventListener) == null ? void 0 : _a.call(
        target,
        type.startsWith("wxt:") ? getUniqueEventName(type) : type,
        handler,
        {
          ...options,
          signal: this.signal
        }
      );
    }
    /**
     * @internal
     * Abort the abort controller and execute all `onInvalidated` listeners.
     */
    notifyInvalidated() {
      this.abort("Content script context invalidated");
      logger$1.debug(
        `Content script "${this.contentScriptName}" context invalidated`
      );
    }
    stopOldScripts() {
      window.postMessage(
        {
          type: _ContentScriptContext.SCRIPT_STARTED_MESSAGE_TYPE,
          contentScriptName: this.contentScriptName,
          messageId: Math.random().toString(36).slice(2)
        },
        "*"
      );
    }
    verifyScriptStartedEvent(event) {
      var _a, _b, _c;
      const isScriptStartedEvent = ((_a = event.data) == null ? void 0 : _a.type) === _ContentScriptContext.SCRIPT_STARTED_MESSAGE_TYPE;
      const isSameContentScript = ((_b = event.data) == null ? void 0 : _b.contentScriptName) === this.contentScriptName;
      const isNotDuplicate = !this.receivedMessageIds.has((_c = event.data) == null ? void 0 : _c.messageId);
      return isScriptStartedEvent && isSameContentScript && isNotDuplicate;
    }
    listenForNewerScripts(options) {
      let isFirst = true;
      const cb = (event) => {
        if (this.verifyScriptStartedEvent(event)) {
          this.receivedMessageIds.add(event.data.messageId);
          const wasFirst = isFirst;
          isFirst = false;
          if (wasFirst && (options == null ? void 0 : options.ignoreFirstEvent)) return;
          this.notifyInvalidated();
        }
      };
      addEventListener("message", cb);
      this.onInvalidated(() => removeEventListener("message", cb));
    }
  };
  __publicField(_ContentScriptContext, "SCRIPT_STARTED_MESSAGE_TYPE", getUniqueEventName(
    "wxt:content-script-started"
  ));
  let ContentScriptContext = _ContentScriptContext;
  const nullKey = Symbol("null");
  let keyCounter = 0;
  class ManyKeysMap extends Map {
    constructor() {
      super();
      this._objectHashes = /* @__PURE__ */ new WeakMap();
      this._symbolHashes = /* @__PURE__ */ new Map();
      this._publicKeys = /* @__PURE__ */ new Map();
      const [pairs] = arguments;
      if (pairs === null || pairs === void 0) {
        return;
      }
      if (typeof pairs[Symbol.iterator] !== "function") {
        throw new TypeError(typeof pairs + " is not iterable (cannot read property Symbol(Symbol.iterator))");
      }
      for (const [keys, value] of pairs) {
        this.set(keys, value);
      }
    }
    _getPublicKeys(keys, create = false) {
      if (!Array.isArray(keys)) {
        throw new TypeError("The keys parameter must be an array");
      }
      const privateKey = this._getPrivateKey(keys, create);
      let publicKey;
      if (privateKey && this._publicKeys.has(privateKey)) {
        publicKey = this._publicKeys.get(privateKey);
      } else if (create) {
        publicKey = [...keys];
        this._publicKeys.set(privateKey, publicKey);
      }
      return { privateKey, publicKey };
    }
    _getPrivateKey(keys, create = false) {
      const privateKeys = [];
      for (let key of keys) {
        if (key === null) {
          key = nullKey;
        }
        const hashes = typeof key === "object" || typeof key === "function" ? "_objectHashes" : typeof key === "symbol" ? "_symbolHashes" : false;
        if (!hashes) {
          privateKeys.push(key);
        } else if (this[hashes].has(key)) {
          privateKeys.push(this[hashes].get(key));
        } else if (create) {
          const privateKey = `@@mkm-ref-${keyCounter++}@@`;
          this[hashes].set(key, privateKey);
          privateKeys.push(privateKey);
        } else {
          return false;
        }
      }
      return JSON.stringify(privateKeys);
    }
    set(keys, value) {
      const { publicKey } = this._getPublicKeys(keys, true);
      return super.set(publicKey, value);
    }
    get(keys) {
      const { publicKey } = this._getPublicKeys(keys);
      return super.get(publicKey);
    }
    has(keys) {
      const { publicKey } = this._getPublicKeys(keys);
      return super.has(publicKey);
    }
    delete(keys) {
      const { publicKey, privateKey } = this._getPublicKeys(keys);
      return Boolean(publicKey && super.delete(publicKey) && this._publicKeys.delete(privateKey));
    }
    clear() {
      super.clear();
      this._symbolHashes.clear();
      this._publicKeys.clear();
    }
    get [Symbol.toStringTag]() {
      return "ManyKeysMap";
    }
    get size() {
      return super.size;
    }
  }
  new ManyKeysMap();
  function initPlugins() {
  }
  function print(method, ...args) {
    if (typeof args[0] === "string") {
      const message = args.shift();
      method(`[wxt] ${message}`, ...args);
    } else {
      method("[wxt]", ...args);
    }
  }
  const logger = {
    debug: (...args) => print(console.debug, ...args),
    log: (...args) => print(console.log, ...args),
    warn: (...args) => print(console.warn, ...args),
    error: (...args) => print(console.error, ...args)
  };
  const result = (async () => {
    try {
      initPlugins();
      const { main, ...options } = definition;
      const ctx = new ContentScriptContext("content", options);
      return await main(ctx);
    } catch (err) {
      logger.error(
        `The content script "${"content"}" crashed on startup!`,
        err
      );
      throw err;
    }
  })();
  return result;
})();
content;
//# sourceMappingURL=data:application/json;charset=utf-8;base64,eyJ2ZXJzaW9uIjozLCJmaWxlIjoiY29udGVudC5qcyIsInNvdXJjZXMiOlsiLi4vLi4vLi4vbm9kZV9tb2R1bGVzL3d4dC9kaXN0L3NhbmRib3gvZGVmaW5lLWNvbnRlbnQtc2NyaXB0Lm1qcyIsIi4uLy4uLy4uL2VudHJ5cG9pbnRzL2NvbnRlbnQudHMiLCIuLi8uLi8uLi9ub2RlX21vZHVsZXMvd2ViZXh0ZW5zaW9uLXBvbHlmaWxsL2Rpc3QvYnJvd3Nlci1wb2x5ZmlsbC5qcyIsIi4uLy4uLy4uL25vZGVfbW9kdWxlcy93eHQvZGlzdC9icm93c2VyL2luZGV4Lm1qcyIsIi4uLy4uLy4uL25vZGVfbW9kdWxlcy93eHQvZGlzdC9zYW5kYm94L3V0aWxzL2xvZ2dlci5tanMiLCIuLi8uLi8uLi9ub2RlX21vZHVsZXMvd3h0L2Rpc3QvY2xpZW50L2NvbnRlbnQtc2NyaXB0cy9jdXN0b20tZXZlbnRzLm1qcyIsIi4uLy4uLy4uL25vZGVfbW9kdWxlcy93eHQvZGlzdC9jbGllbnQvY29udGVudC1zY3JpcHRzL2xvY2F0aW9uLXdhdGNoZXIubWpzIiwiLi4vLi4vLi4vbm9kZV9tb2R1bGVzL3d4dC9kaXN0L2NsaWVudC9jb250ZW50LXNjcmlwdHMvY29udGVudC1zY3JpcHQtY29udGV4dC5tanMiLCIuLi8uLi8uLi9ub2RlX21vZHVsZXMvbWFueS1rZXlzLW1hcC9pbmRleC5qcyIsIi4uLy4uLy4uL25vZGVfbW9kdWxlcy9AMW5hdHN1L3dhaXQtZWxlbWVudC9kaXN0L2luZGV4Lm1qcyJdLCJzb3VyY2VzQ29udGVudCI6WyJleHBvcnQgZnVuY3Rpb24gZGVmaW5lQ29udGVudFNjcmlwdChkZWZpbml0aW9uKSB7XG4gIHJldHVybiBkZWZpbml0aW9uO1xufVxuIiwiZXhwb3J0IGRlZmF1bHQgZGVmaW5lQ29udGVudFNjcmlwdCh7XG4gIG1hdGNoZXM6IFtcbiAgICAnKjovL21vdmllLmRvdWJhbi5jb20vKicgXG4gIF0sXG4gIHJ1bkF0OiAnZG9jdW1lbnRfaWRsZScsXG4gIG1haW4oKSB7XG4gICAgY29uc29sZS5sb2coJ0RvdWJhbiBTY3JhcGVyIENvbnRlbnQgU2NyaXB0IExvYWRlZCAodjEuMyknKTtcbiAgICBcbiAgICAvLyBOb3RpZnkgYmFja2dyb3VuZCB0aGF0IHdlIGFyZSBhbGl2ZSAoSGVhcnRiZWF0KVxuICAgIGNocm9tZS5ydW50aW1lLnNlbmRNZXNzYWdlKHsgYWN0aW9uOiAnY29udGVudFNjcmlwdFJlYWR5JyB9KTtcblxuICAgIGNvbnN0IHNsZWVwID0gKG1zOiBudW1iZXIpID0+IG5ldyBQcm9taXNlKHJlc29sdmUgPT4gc2V0VGltZW91dChyZXNvbHZlLCBtcykpO1xuXG4gICAgZnVuY3Rpb24gZ2V0VGV4dChzZWxlY3Rvcjogc3RyaW5nLCBjb250ZXh0OiBFbGVtZW50IHwgRG9jdW1lbnQgPSBkb2N1bWVudCk6IHN0cmluZyB7XG4gICAgICBjb25zdCBlbCA9IGNvbnRleHQucXVlcnlTZWxlY3RvcihzZWxlY3RvcikgYXMgSFRNTEVsZW1lbnQ7XG4gICAgICByZXR1cm4gZWwgPyBlbC5pbm5lclRleHQudHJpbSgpIDogJyc7XG4gICAgfVxuXG4gICAgZnVuY3Rpb24gbmF2aWdhdGVUbyh1cmw6IHN0cmluZykge1xuICAgICAgaWYgKCF1cmwgfHwgdXJsLnN0YXJ0c1dpdGgoJ2phdmFzY3JpcHQnKSkgcmV0dXJuO1xuICAgICAgY2hyb21lLnJ1bnRpbWUuc2VuZE1lc3NhZ2UoeyBhY3Rpb246ICduYXZpZ2F0ZScsIHVybDogdXJsIH0pO1xuICAgIH1cblxuICAgIGZ1bmN0aW9uIHJlcG9ydFByb2dyZXNzKG1lc3NhZ2U6IHN0cmluZywgaXNFcnJvciA9IGZhbHNlKSB7XG4gICAgICBjaHJvbWUucnVudGltZS5zZW5kTWVzc2FnZSh7IGFjdGlvbjogJ3VwZGF0ZVByb2dyZXNzJywgbWVzc2FnZSwgaXNFcnJvciB9KTtcbiAgICB9XG5cbiAgICAvLyAtLS0gRGlzcGF0Y2hlciAtLS1cbiAgICBpZiAobG9jYXRpb24uaHJlZi5pbmNsdWRlcygnc3ViamVjdCcpKSB7XG4gICAgICAvLyBEZWZlciBleGVjdXRpb24gc2xpZ2h0bHkgdG8gZW5zdXJlIGZ1bmN0aW9ucyBhcmUgZGVmaW5lZC9ob2lzdGVkPyBcbiAgICAgIC8vIEFjdHVhbGx5LCBpbiBFUyBtb2R1bGVzL1RTLCBob2lzdGluZyB3b3JrcyBpZiB0aGV5IGFyZSB0b3AtbGV2ZWwuXG4gICAgICAvLyBCdXQgbGV0J3MgY2hlY2sgaWYgaGFuZGxlTW92aWVQYWdlIGlzIGFjdHVhbGx5IGRlZmluZWQgYmVsb3cuXG4gICAgICAvLyBJdCBzZWVtcyBJIG1pZ2h0IGhhdmUgZGVsZXRlZCBoYW5kbGVNb3ZpZVBhZ2UgZGVmaW5pdGlvbiBpbiBwcmV2aW91cyBTZWFyY2hSZXBsYWNlP1xuICAgICAgLy8gTGV0IG1lIHJlLWFkZCBpdCBvciBmaW5kIHdoZXJlIGl0IHdlbnQuXG4gICAgICAvLyBXYWl0LCBpbiB0aGUgUmVhZCBvdXRwdXQsIEkgc2VlICdoYW5kbGVMaXN0UGFnZScgYW5kICdwcm9jZXNzTmV4dEluUXVldWUnLCBidXQgSSBET04nVCBTRUUgJ2hhbmRsZU1vdmllUGFnZScgZGVmaW5pdGlvbiFcbiAgICAgIC8vIEl0IHdhcyBsb3N0ISBJIG5lZWQgdG8gcmUtaW1wbGVtZW50IGl0LlxuICAgICAgc2V0VGltZW91dChoYW5kbGVNb3ZpZVBhZ2UsIDEwMCk7IFxuICAgIH0gZWxzZSB7XG4gICAgICAvLyBMaXN0IFBhZ2UgTG9naWMgKE9yY2hlc3RyYXRvcilcbiAgICAgIGhhbmRsZUxpc3RQYWdlKCk7XG4gICAgfVxuXG4gICAgLy8gLS0tIE1lc3NhZ2UgTGlzdGVuZXIgLS0tXG4gICAgY2hyb21lLnJ1bnRpbWUub25NZXNzYWdlLmFkZExpc3RlbmVyKChyZXF1ZXN0LCBzZW5kZXIsIHNlbmRSZXNwb25zZSkgPT4ge1xuICAgICAgaWYgKHJlcXVlc3QuYWN0aW9uID09PSAnc3RhcnRCYXRjaCcpIHtcbiAgICAgICAgLy8gT25seSBzdGFydCBpZiB3ZSBhcmUgb24gYSBsaXN0IHBhZ2Ugb3IgcG9wdXAgdHJpZ2dlcmVkIGl0IGV4cGxpY2l0bHlcbiAgICAgICAgLy8gSWYgd2UgYXJlIG9uIGEgbW92aWUgcGFnZSwgd2UgYXJlIGEgd29ya2VyLCBzbyB3ZSBpZ25vcmUgJ3N0YXJ0QmF0Y2gnIHVzdWFsbHksXG4gICAgICAgIC8vIFVOTEVTUyB0aGlzIGlzIHRoZSBmaXJzdCBvcGVuLiBCdXQgJ3Byb2Nlc3NOZXh0SW5RdWV1ZScgaGFuZGxlcyB0aGUgZmxvdy5cbiAgICAgICAgLy8gQWN0dWFsbHksIHdlIHdhbnQgdGhlIENVUlJFTlQgdGFiIHRvIGJlY29tZSB0aGUgT3JjaGVzdHJhdG9yLlxuICAgICAgICBpZiAoIWxvY2F0aW9uLmhyZWYuaW5jbHVkZXMoJ3N1YmplY3QnKSkge1xuICAgICAgICAgICAgIGNvbnNvbGUubG9nKCdTdGFydGluZyBCYXRjaCBhcyBPcmNoZXN0cmF0b3IuLi4nKTtcbiAgICAgICAgICAgICBwcm9jZXNzTmV4dEluUXVldWUoKTtcbiAgICAgICAgfVxuICAgICAgfSBcbiAgICAgIGVsc2UgaWYgKHJlcXVlc3QuYWN0aW9uID09PSAnZXh0cmFjdElkcycpIHtcbiAgICAgICAgLy8gU3luY2hyb25vdXMgZXh0cmFjdGlvbiByZXF1ZXN0ZWQgYnkgUG9wdXBcbiAgICAgICAgY29uc3QgbW92aWVzID0gZXh0cmFjdElkc0Zyb21QYWdlKCk7XG4gICAgICAgIHNlbmRSZXNwb25zZSh7IGlkczogbW92aWVzIH0pOyAvLyBOb3RlOiAnaWRzJyBub3cgY29udGFpbnMgbW92aWUgb2JqZWN0c1xuICAgICAgfVxuICAgICAgZWxzZSBpZiAocmVxdWVzdC5hY3Rpb24gPT09ICdzdGFydEF1dG9FeHRyYWN0Jykge1xuICAgICAgICBzdGFydEF1dG9FeHRyYWN0aW9uKHJlcXVlc3QudGFyZ2V0Q291bnQpO1xuICAgICAgICBzZW5kUmVzcG9uc2UoeyBzdGF0dXM6ICdzdGFydGVkJyB9KTtcbiAgICAgIH1cbiAgICAgIGVsc2UgaWYgKHJlcXVlc3QuYWN0aW9uID09PSAnc3RvcEF1dG9FeHRyYWN0Jykge1xuICAgICAgICBzdG9wQXV0b0V4dHJhY3Rpb24oKTtcbiAgICAgICAgc2VuZFJlc3BvbnNlKHsgc3RhdHVzOiAnc3RvcHBlZCcgfSk7XG4gICAgICB9XG4gICAgfSk7XG5cbiAgICAvLyAtLS0gQXV0byBFeHRyYWN0aW9uIExvZ2ljIC0tLVxuICAgIGxldCBhdXRvRXh0cmFjdEludGVydmFsOiBhbnkgPSBudWxsO1xuICAgIGxldCBhdXRvRXh0cmFjdFRhcmdldCA9IDA7XG4gICAgbGV0IGlzQXV0b0V4dHJhY3RpbmcgPSBmYWxzZTsgLy8gVHJhY2sgc3RhdGUgd2l0aGluIGNvbnRlbnQgc2NyaXB0XG5cbiAgICBhc3luYyBmdW5jdGlvbiBzdGFydEF1dG9FeHRyYWN0aW9uKHRhcmdldDogbnVtYmVyKSB7XG4gICAgICAgIGlmIChhdXRvRXh0cmFjdEludGVydmFsKSBjbGVhckludGVydmFsKGF1dG9FeHRyYWN0SW50ZXJ2YWwpO1xuICAgICAgICBhdXRvRXh0cmFjdFRhcmdldCA9IHRhcmdldDtcbiAgICAgICAgaXNBdXRvRXh0cmFjdGluZyA9IHRydWU7XG4gICAgICAgIFxuICAgICAgICAvLyBQZXJzaXN0IHN0YXRlIHRvIHN0b3JhZ2VcbiAgICAgICAgYXdhaXQgY2hyb21lLnN0b3JhZ2UubG9jYWwuc2V0KHsgaXNBdXRvRXh0cmFjdGluZzogdHJ1ZSwgYXV0b0V4dHJhY3RUYXJnZXQ6IHRhcmdldCB9KTtcbiAgICAgICAgLy8gTm90aWZ5IHBvcHVwIHRvIHVwZGF0ZSBpdHMgVUlcbiAgICAgICAgY2hyb21lLnJ1bnRpbWUuc2VuZE1lc3NhZ2UoeyBhY3Rpb246ICdhdXRvRXh0cmFjdFN0YXR1c1VwZGF0ZScsIGlzQXV0b0V4dHJhY3Rpbmc6IHRydWUsIHRhcmdldENvdW50OiB0YXJnZXQgfSk7XG4gICAgICAgIFxuICAgICAgICBjb25zb2xlLmxvZyhgU3RhcnRpbmcgYXV0by1leHRyYWN0aW9uLiBUYXJnZXQ6ICR7dGFyZ2V0fWApO1xuICAgICAgICBcbiAgICAgICAgLy8gQ3JlYXRlIGEgZmxvYXRpbmcgY291bnRlciBvbiB0aGUgcGFnZVxuICAgICAgICBsZXQgY291bnRlciA9IGRvY3VtZW50LmdldEVsZW1lbnRCeUlkKCdkYi1zY3JhcGVyLWNvdW50ZXInKTtcbiAgICAgICAgaWYgKCFjb3VudGVyKSB7XG4gICAgICAgICAgICBjb3VudGVyID0gZG9jdW1lbnQuY3JlYXRlRWxlbWVudCgnZGl2Jyk7XG4gICAgICAgICAgICBjb3VudGVyLmlkID0gJ2RiLXNjcmFwZXItY291bnRlcic7XG4gICAgICAgICAgICBjb3VudGVyLnN0eWxlLmNzc1RleHQgPSAncG9zaXRpb246Zml4ZWQ7IHRvcDoxMHB4OyByaWdodDoxMHB4OyBiYWNrZ3JvdW5kOnJnYmEoMCwwLDAsMC44KTsgY29sb3I6d2hpdGU7IHBhZGRpbmc6MTBweDsgei1pbmRleDo5OTk5OTsgYm9yZGVyLXJhZGl1czo1cHg7IGZvbnQtc2l6ZToxNHB4Oyc7XG4gICAgICAgICAgICBkb2N1bWVudC5ib2R5LmFwcGVuZENoaWxkKGNvdW50ZXIpO1xuICAgICAgICB9XG4gICAgICAgIGNvdW50ZXIuaW5uZXJUZXh0ID0gJ0F1dG8tRXh0cmFjdCBBY3RpdmUuIFBsZWFzZSBTY3JvbGwuLi4nO1xuXG4gICAgICAgIGF1dG9FeHRyYWN0SW50ZXJ2YWwgPSBzZXRJbnRlcnZhbCgoKSA9PiB7XG4gICAgICAgICAgICBjb25zdCBtb3ZpZXMgPSBleHRyYWN0SWRzRnJvbVBhZ2UoKTtcbiAgICAgICAgICAgIGNvbnNvbGUubG9nKCdbQ29udGVudCBTY3JpcHRdIEV4dHJhY3RlZCBtb3ZpZXMgZm9yIGF1dG8tZXh0cmFjdDonLCBtb3ZpZXMubGVuZ3RoLCBtb3ZpZXMpO1xuICAgICAgICAgICAgXG4gICAgICAgICAgICAvLyBTZW5kIGRpc2NvdmVyZWQgbW92aWVzIHRvIGJhY2tncm91bmQvcG9wdXAgdG8gc2F2ZVxuICAgICAgICAgICAgaWYgKG1vdmllcy5sZW5ndGggPiAwKSB7XG4gICAgICAgICAgICAgICAgY2hyb21lLnJ1bnRpbWUuc2VuZE1lc3NhZ2UoeyBcbiAgICAgICAgICAgICAgICAgICAgYWN0aW9uOiAnYXV0b0V4dHJhY3REYXRhJywgXG4gICAgICAgICAgICAgICAgICAgIG1vdmllczogbW92aWVzXG4gICAgICAgICAgICAgICAgfSwgKHJlc3BvbnNlKSA9PiB7XG4gICAgICAgICAgICAgICAgICAgIGNvbnNvbGUubG9nKGBbQ29udGVudCBTY3JpcHRdIE1lc3NhZ2UgcmVzcG9uc2U6IHRvdGFsQ291bnQ9JHtyZXNwb25zZT8udG90YWxDb3VudH0sIGF1dG9FeHRyYWN0VGFyZ2V0PSR7YXV0b0V4dHJhY3RUYXJnZXR9YCk7XG4gICAgICAgICAgICAgICAgICAgIGlmIChyZXNwb25zZSAmJiByZXNwb25zZS50b3RhbENvdW50ID49IGF1dG9FeHRyYWN0VGFyZ2V0KSB7XG4gICAgICAgICAgICAgICAgICAgICAgICBzdG9wQXV0b0V4dHJhY3Rpb24oKTtcbiAgICAgICAgICAgICAgICAgICAgICAgIGFsZXJ0KGBUYXJnZXQgcmVhY2hlZCEgQ29sbGVjdGVkICR7cmVzcG9uc2UudG90YWxDb3VudH0gbW92aWVzLmApO1xuICAgICAgICAgICAgICAgICAgICB9IGVsc2UgaWYgKHJlc3BvbnNlKSB7XG4gICAgICAgICAgICAgICAgICAgICAgICBjb25zdCBjb3VudGVyID0gZG9jdW1lbnQuZ2V0RWxlbWVudEJ5SWQoJ2RiLXNjcmFwZXItY291bnRlcicpO1xuICAgICAgICAgICAgICAgICAgICAgICAgaWYgKGNvdW50ZXIpIGNvdW50ZXIuaW5uZXJUZXh0ID0gYENvbGxlY3RlZDogJHtyZXNwb25zZS50b3RhbENvdW50fSAvICR7YXV0b0V4dHJhY3RUYXJnZXR9XFxuS2VlcCBTY3JvbGxpbmcuLi5gO1xuICAgICAgICAgICAgICAgICAgICB9XG4gICAgICAgICAgICAgICAgfSk7XG4gICAgICAgICAgICB9XG4gICAgICAgIH0sIDIwMDApOyAvLyBDaGVjayBldmVyeSAyIHNlY29uZHNcbiAgICB9XG5cbiAgICBhc3luYyBmdW5jdGlvbiBzdG9wQXV0b0V4dHJhY3Rpb24oKSB7XG4gICAgICAgIGNvbnNvbGUubG9nKCdbQ29udGVudCBTY3JpcHRdIHN0b3BBdXRvRXh0cmFjdGlvbiBjYWxsZWQuIEN1cnJlbnQgYXV0b0V4dHJhY3RUYXJnZXQ6JywgYXV0b0V4dHJhY3RUYXJnZXQpO1xuICAgICAgICBpZiAoYXV0b0V4dHJhY3RJbnRlcnZhbCkge1xuICAgICAgICAgICAgY2xlYXJJbnRlcnZhbChhdXRvRXh0cmFjdEludGVydmFsKTtcbiAgICAgICAgICAgIGF1dG9FeHRyYWN0SW50ZXJ2YWwgPSBudWxsO1xuICAgICAgICB9XG4gICAgICAgIGlzQXV0b0V4dHJhY3RpbmcgPSBmYWxzZTtcbiAgICAgICAgLy8gUGVyc2lzdCBzdGF0ZSB0byBzdG9yYWdlXG4gICAgICAgIGF3YWl0IGNocm9tZS5zdG9yYWdlLmxvY2FsLnNldCh7IGlzQXV0b0V4dHJhY3Rpbmc6IGZhbHNlLCBhdXRvRXh0cmFjdFRhcmdldDogMCB9KTtcbiAgICAgICAgLy8gTm90aWZ5IHBvcHVwIHRvIHVwZGF0ZSBpdHMgVUlcbiAgICAgICAgY2hyb21lLnJ1bnRpbWUuc2VuZE1lc3NhZ2UoeyBhY3Rpb246ICdhdXRvRXh0cmFjdFN0YXR1c1VwZGF0ZScsIGlzQXV0b0V4dHJhY3Rpbmc6IGZhbHNlIH0pO1xuXG4gICAgICAgIGNvbnN0IGNvdW50ZXIgPSBkb2N1bWVudC5nZXRFbGVtZW50QnlJZCgnZGItc2NyYXBlci1jb3VudGVyJyk7XG4gICAgICAgIGlmIChjb3VudGVyKSBjb3VudGVyLnJlbW92ZSgpO1xuICAgICAgICBjb25zb2xlLmxvZygnQXV0by1leHRyYWN0aW9uIHN0b3BwZWQuJyk7XG4gICAgfVxuXG4gICAgLy8gLS0tIEhlbHBlcjogRXh0cmFjdCBDYXRlZ29yeSAtLS1cbiAgICBmdW5jdGlvbiBnZXRDYXRlZ29yeUZyb21QYWdlKCk6IHN0cmluZyB7XG4gICAgICAgIGNvbnNvbGUubG9nKCdbZ2V0Q2F0ZWdvcnlGcm9tUGFnZV0gQ3VycmVudCBVUkw6JywgbG9jYXRpb24uaHJlZik7XG4gICAgICAgIGNvbnN0IHVybCA9IG5ldyBVUkwobG9jYXRpb24uaHJlZik7XG5cbiAgICAgICAgLy8gMS4gUHJpb3JpdHk6IFVSTCBQYXJhbSAoTW9zdCByZWxpYWJsZSBmb3IgVHlwZXJhbmspXG4gICAgICAgIGNvbnN0IHR5cGVOYW1lID0gdXJsLnNlYXJjaFBhcmFtcy5nZXQoJ3R5cGVfbmFtZScpO1xuICAgICAgICBpZiAodHlwZU5hbWUpIHtcbiAgICAgICAgICAgIGNvbnN0IGRlY29kZWRUeXBlTmFtZSA9IGRlY29kZVVSSUNvbXBvbmVudCh0eXBlTmFtZSk7XG4gICAgICAgICAgICBjb25zb2xlLmxvZygnW2dldENhdGVnb3J5RnJvbVBhZ2VdIEZvdW5kIHR5cGVfbmFtZSBpbiBVUkw6JywgdHlwZU5hbWUsICdEZWNvZGVkOicsIGRlY29kZWRUeXBlTmFtZSk7XG4gICAgICAgICAgICByZXR1cm4gZGVjb2RlZFR5cGVOYW1lO1xuICAgICAgICB9XG5cbiAgICAgICAgLy8gMi4gUHJpb3JpdHk6IFVSTCBQYXRoIChUYWdzKVxuICAgICAgICBpZiAodXJsLnBhdGhuYW1lLmluY2x1ZGVzKCcvdGFnLycpKSB7XG4gICAgICAgICAgICB0cnkge1xuICAgICAgICAgICAgICAgIGNvbnN0IHRhZ0NhdGVnb3J5ID0gZGVjb2RlVVJJQ29tcG9uZW50KHVybC5wYXRobmFtZS5zcGxpdCgnL3RhZy8nKVsxXS5zcGxpdCgnPycpWzBdKTtcbiAgICAgICAgICAgICAgICBjb25zb2xlLmxvZygnW2dldENhdGVnb3J5RnJvbVBhZ2VdIEZvdW5kIHRhZyBpbiBVUkwgcGF0aDonLCB0YWdDYXRlZ29yeSk7XG4gICAgICAgICAgICAgICAgcmV0dXJuIHRhZ0NhdGVnb3J5O1xuICAgICAgICAgICAgfSBjYXRjaCAoZSkge1xuICAgICAgICAgICAgICAgIGNvbnNvbGUud2FybignW2dldENhdGVnb3J5RnJvbVBhZ2VdIEVycm9yIGRlY29kaW5nIHRhZyBmcm9tIFVSTCBwYXRoOicsIGUpO1xuICAgICAgICAgICAgfVxuICAgICAgICB9XG5cbiAgICAgICAgLy8gMy4gUHJpb3JpdHk6IFBhZ2UgVGl0bGUgKEgxKVxuICAgICAgICBjb25zdCBoMSA9IGRvY3VtZW50LnF1ZXJ5U2VsZWN0b3IoJ2gxJyk7XG4gICAgICAgIGlmIChoMSkge1xuICAgICAgICAgICAgY29uc3QgdGV4dCA9IGgxLmlubmVyVGV4dC50cmltKCk7XG4gICAgICAgICAgICBjb25zb2xlLmxvZygnW2dldENhdGVnb3J5RnJvbVBhZ2VdIEZvdW5kIEgxIHRleHQ6JywgdGV4dCk7XG4gICAgICAgICAgICBpZiAodGV4dC5pbmNsdWRlcygn5YiG57G75o6S6KGM5qacJykpIHtcbiAgICAgICAgICAgICAgICBjb25zdCBwYXJ0cyA9IHRleHQuc3BsaXQoJy0nKTtcbiAgICAgICAgICAgICAgICBpZiAocGFydHMubGVuZ3RoID4gMSkge1xuICAgICAgICAgICAgICAgICAgICBjb25zdCBoMUNhdGVnb3J5ID0gcGFydHNbcGFydHMubGVuZ3RoIC0gMV0udHJpbSgpO1xuICAgICAgICAgICAgICAgICAgICBjb25zb2xlLmxvZygnW2dldENhdGVnb3J5RnJvbVBhZ2VdIEV4dHJhY3RlZCBmcm9tIEgxICjliIbnsbvmjpLooYzmppwpOicsIGgxQ2F0ZWdvcnkpO1xuICAgICAgICAgICAgICAgICAgICByZXR1cm4gaDFDYXRlZ29yeTtcbiAgICAgICAgICAgICAgICB9XG4gICAgICAgICAgICB9XG4gICAgICAgICAgICBpZiAodGV4dC5pbmNsdWRlcygnVG9wIDI1MCcpKSB7XG4gICAgICAgICAgICAgICAgY29uc29sZS5sb2coJ1tnZXRDYXRlZ29yeUZyb21QYWdlXSBFeHRyYWN0ZWQgZnJvbSBIMSAoVG9wIDI1MCk6IFRvcCAyNTAnKTtcbiAgICAgICAgICAgICAgICByZXR1cm4gJ1RvcCAyNTAnO1xuICAgICAgICAgICAgfVxuICAgICAgICAgICAgaWYgKHRleHQuaW5jbHVkZXMoJ+eDremXqOeUteW9sScpKSB7XG4gICAgICAgICAgICAgICAgY29uc29sZS5sb2coJ1tnZXRDYXRlZ29yeUZyb21QYWdlXSBFeHRyYWN0ZWQgZnJvbSBIMSAo54Ot6Zeo55S15b2xKTog54Ot6Zeo55S15b2xJyk7XG4gICAgICAgICAgICAgICAgcmV0dXJuICfng63pl6jnlLXlvbEnO1xuICAgICAgICAgICAgfVxuICAgICAgICB9XG4gICAgICAgIFxuICAgICAgICAvLyA0LiBGYWxsYmFjazogRG9jdW1lbnQgVGl0bGVcbiAgICAgICAgaWYgKGRvY3VtZW50LnRpdGxlLmluY2x1ZGVzKCfliIbnsbvmjpLooYzmppwnKSkge1xuICAgICAgICAgICAgIGNvbnN0IHBhcnRzID0gZG9jdW1lbnQudGl0bGUuc3BsaXQoJy0nKTtcbiAgICAgICAgICAgICBpZiAocGFydHMubGVuZ3RoID4gMSkge1xuICAgICAgICAgICAgICAgICBjb25zdCBkb2NUaXRsZUNhdGVnb3J5ID0gcGFydHNbMF0ucmVwbGFjZSgn6LGG55Oj55S15b2x5YiG57G75o6S6KGM5qacJywgJycpLnRyaW0oKTtcbiAgICAgICAgICAgICAgICAgY29uc29sZS5sb2coJ1tnZXRDYXRlZ29yeUZyb21QYWdlXSBFeHRyYWN0ZWQgZnJvbSBEb2N1bWVudCBUaXRsZSAo5YiG57G75o6S6KGM5qacKTonLCBkb2NUaXRsZUNhdGVnb3J5KTtcbiAgICAgICAgICAgICAgICAgcmV0dXJuIGRvY1RpdGxlQ2F0ZWdvcnk7XG4gICAgICAgICAgICAgfVxuICAgICAgICB9XG5cbiAgICAgICAgLy8gNS4gRmFsbGJhY2sgVVJMIFBhdHRlcm5zXG4gICAgICAgIGlmICh1cmwucGF0aG5hbWUuaW5jbHVkZXMoJy9jaGFydCcpKSB7XG4gICAgICAgICAgICBjb25zb2xlLmxvZygnW2dldENhdGVnb3J5RnJvbVBhZ2VdIEV4dHJhY3RlZCBmcm9tIFVSTCBwYXRoIChDaGFydCk6IOaOkuihjOamnCcpO1xuICAgICAgICAgICAgcmV0dXJuICfmjpLooYzmppwnO1xuICAgICAgICB9XG4gICAgICAgIGlmICh1cmwucGF0aG5hbWUuaW5jbHVkZXMoJy90b3AyNTAnKSkge1xuICAgICAgICAgICAgY29uc29sZS5sb2coJ1tnZXRDYXRlZ29yeUZyb21QYWdlXSBFeHRyYWN0ZWQgZnJvbSBVUkwgcGF0aCAoVG9wMjUwKTogVG9wMjUwJyk7XG4gICAgICAgICAgICByZXR1cm4gJ1RvcDI1MCc7XG4gICAgICAgIH1cbiAgICAgICAgXG4gICAgICAgIGNvbnNvbGUubG9nKCdbZ2V0Q2F0ZWdvcnlGcm9tUGFnZV0gRmluYWwgZmFsbGJhY2s6IFVua25vd24nKTtcbiAgICAgICAgcmV0dXJuICdVbmtub3duJztcbiAgICB9XG5cbiAgICAvLyAtLS0gRXh0cmFjdGlvbiBMb2dpYyAtLS1cbiAgICBmdW5jdGlvbiBleHRyYWN0SWRzRnJvbVBhZ2UoKTogYW55W10ge1xuICAgICAgLy8gMS4gVHlwZXJhbmsgLyBDaGFydCAvIFRhZyBQYWdlXG4gICAgICBjb25zdCBjYXRlZ29yeSA9IGdldENhdGVnb3J5RnJvbVBhZ2UoKTtcbiAgICAgIGNvbnNvbGUubG9nKCdbZXh0cmFjdElkc0Zyb21QYWdlXSBDYXRlZ29yeSBvYnRhaW5lZDonLCBjYXRlZ29yeSk7XG4gICAgICBjb25zdCBpdGVtcyA9IGRvY3VtZW50LnF1ZXJ5U2VsZWN0b3JBbGwoJy5tb3ZpZS1jb250ZW50LCAuaXRlbSwgLnBsMiwgLmxpc3Qtd3AsIC5ncmlkLXZpZXcgLml0ZW0nKTtcbiAgICAgIFxuICAgICAgY29uc3QgbW92aWVzOiBhbnlbXSA9IFtdO1xuICAgICAgXG4gICAgICBpdGVtcy5mb3JFYWNoKChpdGVtLCBpbmRleCkgPT4ge1xuICAgICAgICB0cnkge1xuICAgICAgICAgIGNvbnN0IGxpbmsgPSBpdGVtLnF1ZXJ5U2VsZWN0b3IoJ2FbaHJlZio9XCIvc3ViamVjdC9cIl0nKSBhcyBIVE1MQW5jaG9yRWxlbWVudDtcbiAgICAgICAgICBpZiAoIWxpbmspIHJldHVybjtcbiAgICAgICAgICBcbiAgICAgICAgICBjb25zdCBocmVmID0gbGluay5nZXRBdHRyaWJ1dGUoJ2hyZWYnKSB8fCAnJztcbiAgICAgICAgICBjb25zdCBtYXRjaCA9IGhyZWYubWF0Y2goL3N1YmplY3RcXC8oXFxkKykvKTtcbiAgICAgICAgICBpZiAoIW1hdGNoKSByZXR1cm47XG4gICAgICAgICAgXG4gICAgICAgICAgY29uc3QgaWQgPSBtYXRjaFsxXTtcbiAgICAgICAgICAvLyBBdm9pZCBkdXBsaWNhdGVzIGluIGN1cnJlbnQgYmF0Y2hcbiAgICAgICAgICBpZiAobW92aWVzLmZpbmQobSA9PiBtLmlkID09PSBpZCkpIHJldHVybjtcblxuICAgICAgICAgIC8vIEV4dHJhY3QgTWV0YWRhdGFcbiAgICAgICAgICBsZXQgdGl0bGUgPSAnJztcbiAgICAgICAgICBsZXQgcmF0aW5nID0gMDtcbiAgICAgICAgICBsZXQgY292ZXIgPSAnJztcbiAgICAgICAgICBsZXQgcmFuayA9IC0xO1xuXG4gICAgICAgICAgLy8gUmFuayBFeHRyYWN0aW9uXG4gICAgICAgICAgIC8vIFR5cGVyYW5rOiA8c3BhbiBjbGFzcz1cInJhbmtcIj4xPC9zcGFuPlxuICAgICAgICAgICAvLyBUb3AyNTA6IDxlbSBjbGFzcz1cIlwiPjE8L2VtPlxuICAgICAgICAgICBjb25zdCByYW5rRWwgPSBpdGVtLnF1ZXJ5U2VsZWN0b3IoJy5yYW5rLCBlbScpO1xuICAgICAgICAgICBpZiAocmFua0VsKSB7XG4gICAgICAgICAgICAgICBjb25zdCByVGV4dCA9IChyYW5rRWwgYXMgSFRNTEVsZW1lbnQpLmlubmVyVGV4dDtcbiAgICAgICAgICAgICAgIGlmIChyVGV4dCkgcmFuayA9IHBhcnNlSW50KHJUZXh0KTtcbiAgICAgICAgICAgfVxuICAgICAgICAgICBcbiAgICAgICAgICAgLy8gRmFsbGJhY2s6IFVzZSBET00gaW5kZXggaWYgcmFuayBub3QgZm91bmQgKE5vdGU6IHRoaXMgaXMgcmVsYXRpdmUgdG8gY3VycmVudCBwYWdlIGxvYWQpXG4gICAgICAgICAgIC8vIEZvciBpbmZpbml0ZSBzY3JvbGwgcGFnZXMgbGlrZSBUYWcgc2VhcmNoLCBpdGVtcyBhcmUgYXBwZW5kZWQsIHNvIGluZGV4KzEgaXMgdGhlIGNvcnJlY3QgcmFuay5cbiAgICAgICAgICAgaWYgKHJhbmsgPT09IC0xIHx8IGlzTmFOKHJhbmspKSB7XG4gICAgICAgICAgICAgICByYW5rID0gaW5kZXggKyAxO1xuICAgICAgICAgICB9XG4gICAgICAgICAgXG4gICAgICAgICAgLy8gVGl0bGUgRXh0cmFjdGlvbiBTdHJhdGVneSAoUHJpb3JpdHkgYmFzZWQpXG4gICAgICAgICAgY29uc3QgdGl0bGVTZWxlY3RvcnMgPSBbXG4gICAgICAgICAgICAgJy5tb3ZpZS1uYW1lLXRleHQnLCAvLyBUeXBlcmFuayBzcGVjaWZpY1xuICAgICAgICAgICAgICcudGl0bGUnLCAgICAgICAgICAgLy8gU3RhbmRhcmQgbGlzdHNcbiAgICAgICAgICAgICAnaW1nW2FsdF0nLCAgICAgICAgIC8vIEltYWdlIGFsdCBhdHRyaWJ1dGUgKHZlcnkgcmVsaWFibGUpXG4gICAgICAgICAgICAgJ2FbdGl0bGVdJyAgICAgICAgICAvLyBMaW5rIHRpdGxlIGF0dHJpYnV0ZVxuICAgICAgICAgIF07XG4gICAgICAgICAgXG4gICAgICAgICAgbGV0IHRpdGxlRWw6IGFueSA9IG51bGw7XG4gICAgICAgICAgZm9yIChjb25zdCBzZWwgb2YgdGl0bGVTZWxlY3RvcnMpIHtcbiAgICAgICAgICAgICB0aXRsZUVsID0gaXRlbS5xdWVyeVNlbGVjdG9yKHNlbCk7XG4gICAgICAgICAgICAgaWYgKHRpdGxlRWwpIHtcbiAgICAgICAgICAgICAgICAgaWYgKHNlbCA9PT0gJ2ltZ1thbHRdJykgdGl0bGUgPSB0aXRsZUVsLmFsdDtcbiAgICAgICAgICAgICAgICAgZWxzZSBpZiAoc2VsID09PSAnYVt0aXRsZV0nKSB0aXRsZSA9IHRpdGxlRWwudGl0bGU7XG4gICAgICAgICAgICAgICAgIGVsc2UgdGl0bGUgPSB0aXRsZUVsLmlubmVyVGV4dC50cmltKCk7XG4gICAgICAgICAgICAgICAgIFxuICAgICAgICAgICAgICAgICBpZiAodGl0bGUgJiYgdGl0bGUgIT09ICcnKSBicmVhaztcbiAgICAgICAgICAgICB9XG4gICAgICAgICAgfVxuICAgICAgICAgIFxuICAgICAgICAgIC8vIEZhbGxiYWNrOiBJZiBzdGlsbCBubyB0aXRsZSwgdHJ5IHRoZSBsaW5rIHRleHQgaXRzZWxmIGJ1dCBjbGVhbiBpdFxuICAgICAgICAgIGlmICghdGl0bGUpIHtcbiAgICAgICAgICAgICBjb25zdCBsaW5rVGV4dCA9IGxpbmsuaW5uZXJUZXh0LnRyaW0oKTtcbiAgICAgICAgICAgICBpZiAobGlua1RleHQgJiYgbGlua1RleHQubGVuZ3RoID4gMCAmJiAhbGlua1RleHQuaW5jbHVkZXMoJ+ivhOS7tycpKSB7XG4gICAgICAgICAgICAgICAgIHRpdGxlID0gbGlua1RleHQuc3BsaXQoJ1xcbicpWzBdOyAvLyBUYWtlIGZpcnN0IGxpbmVcbiAgICAgICAgICAgICB9XG4gICAgICAgICAgfVxuXG4gICAgICAgICAgLy8gUmF0aW5nXG4gICAgICAgICAgY29uc3QgcmF0aW5nRWwgPSBpdGVtLnF1ZXJ5U2VsZWN0b3IoJy5yYXRpbmdfbnVtLCAucmF0aW5nLW51bSwgLnBsJyk7XG4gICAgICAgICAgaWYgKHJhdGluZ0VsKSB7XG4gICAgICAgICAgICAgY29uc3QgciA9IHBhcnNlRmxvYXQoKHJhdGluZ0VsIGFzIEhUTUxFbGVtZW50KS5pbm5lclRleHQpO1xuICAgICAgICAgICAgIGlmICghaXNOYU4ocikpIHJhdGluZyA9IHI7XG4gICAgICAgICAgfVxuXG4gICAgICAgICAgLy8gQ292ZXJcbiAgICAgICAgICBjb25zdCBpbWdFbCA9IGl0ZW0ucXVlcnlTZWxlY3RvcignaW1nJyk7XG4gICAgICAgICAgaWYgKGltZ0VsKSBjb3ZlciA9IGltZ0VsLnNyYztcblxuICAgICAgICAgIC8vIEV4dHJhY3QgR2VucmVzIGZyb20gY2FyZCB0ZXh0IGlmIGF2YWlsYWJsZVxuICAgICAgICAgIC8vIFR5cGVyYW5rOiA8c3BhbiBjbGFzcz1cIm1vdmllLW1pc2NcIj4yMDA4IC8g576O5Zu9IC8g5Ymn5oOFIOeIseaDhSDlpYflubs8L3NwYW4+XG4gICAgICAgICAgLy8gVGFnOiA8ZGl2IGNsYXNzPVwiZGVzY1wiPi4uLiAvIOWJp+aDhSAvIC4uLjwvZGl2PlxuICAgICAgICAgIGxldCBnZW5yZXM6IHN0cmluZ1tdID0gW107XG4gICAgICAgICAgY29uc3QgbWlzY0VsID0gaXRlbS5xdWVyeVNlbGVjdG9yKCcubW92aWUtbWlzYywgLmRlc2MsIC5wbCcpO1xuICAgICAgICAgIGlmIChtaXNjRWwpIHtcbiAgICAgICAgICAgICAgY29uc3QgdGV4dCA9IChtaXNjRWwgYXMgSFRNTEVsZW1lbnQpLmlubmVyVGV4dDtcbiAgICAgICAgICAgICAgLy8gU2ltcGxlIGhldXJpc3RpYzogRG91YmFuIGdlbnJlcyBhcmUgdXN1YWxseSBhZnRlciB0aGUgY291bnRyeS95ZWFyXG4gICAgICAgICAgICAgIC8vIFNwbGl0IGJ5IC8gYW5kIHRyaW0uIEdlbnJlcyBhcmUgdXN1YWxseSBpbiB0aGUgbGFzdCBvciBzZWNvbmQgdG8gbGFzdCBwYXJ0LlxuICAgICAgICAgICAgICAvLyBCdXQgZXh0cmFjdGluZyBhY2N1cmF0ZWx5IGZyb20gbGlzdCB2aWV3IGlzIGhhcmQuIFdlJ2xsIHN0b3JlIHRoZSByYXcgdGV4dCBvciBiZXN0IGVmZm9ydC5cbiAgICAgICAgICAgICAgLy8gRm9yIFR5cGVyYW5rOiBcIjIwMDggLyDnvo7lm70gLyDliafmg4Ug54ix5oOFXCIgLT4gcGFydHNbMl1cbiAgICAgICAgICAgICAgY29uc3QgcGFydHMgPSB0ZXh0LnNwbGl0KCcvJykubWFwKHMgPT4gcy50cmltKCkpO1xuICAgICAgICAgICAgICBpZiAocGFydHMubGVuZ3RoID49IDMpIHtcbiAgICAgICAgICAgICAgICAgIC8vIFVzdWFsbHkgdGhlIGxhc3QgcGFydCBjb250YWlucyBnZW5yZXNcbiAgICAgICAgICAgICAgICAgIGNvbnN0IHBvdGVudGlhbEdlbnJlcyA9IHBhcnRzW3BhcnRzLmxlbmd0aCAtIDFdLnNwbGl0KC9bXFxzLF0rLykuZmlsdGVyKHMgPT4gcy5sZW5ndGggPiAwKTtcbiAgICAgICAgICAgICAgICAgIC8vIEZpbHRlciBvdXQgY29tbW9uIG5vbi1nZW5yZSB3b3JkcyBpZiBuZWVkZWQgKGxpa2UgZGF0ZXMpXG4gICAgICAgICAgICAgICAgICBnZW5yZXMgPSBwb3RlbnRpYWxHZW5yZXMuZmlsdGVyKGcgPT4gIS9eXFxkKyQvLnRlc3QoZykpO1xuICAgICAgICAgICAgICB9XG4gICAgICAgICAgfVxuXG4gICAgICAgICAgbW92aWVzLnB1c2goe1xuICAgICAgICAgICAgaWQsXG4gICAgICAgICAgICB0aXRsZSxcbiAgICAgICAgICAgIHJhdGluZyxcbiAgICAgICAgICAgIGNvdmVyLFxuICAgICAgICAgICAgc291cmNlX2NhdGVnb3J5OiBjYXRlZ29yeSwgLy8gVGhlIGxpc3Qgd2UgYXJlIGN1cnJlbnRseSBvblxuICAgICAgICAgICAgZ2VucmVzOiBnZW5yZXMsICAgICAgICAgICAgLy8gR2VucmVzIGV4dHJhY3RlZCBmcm9tIHRoZSBjYXJkIHRleHRcbiAgICAgICAgICAgIHJhbms6IHJhbmssXG4gICAgICAgICAgICBjb21tZW50czogW10sIFxuICAgICAgICAgICAgc3RhdHVzOiAnbGlzdGVkJyBcbiAgICAgICAgICB9KTtcbiAgICAgICAgfSBjYXRjaCAoZSkge1xuICAgICAgICAgIGNvbnNvbGUud2FybignRXJyb3IgZXh0cmFjdGluZyBpdGVtOicsIGUpO1xuICAgICAgICB9XG4gICAgICB9KTtcbiAgICAgIFxuICAgICAgLy8gRmFsbGJhY2sgZm9yIHNpbXBsZSBsaW5rIGxpc3RzIChpZiBzdHJ1Y3R1cmUgaXMgZGlmZmVyZW50KVxuICAgICAgaWYgKG1vdmllcy5sZW5ndGggPT09IDApIHtcbiAgICAgICAgIGNvbnN0IGxpbmtzID0gZG9jdW1lbnQucXVlcnlTZWxlY3RvckFsbCgnYVtocmVmKj1cIi9zdWJqZWN0L1wiXScpO1xuICAgICAgICAgbGlua3MuZm9yRWFjaChsaW5rID0+IHtcbiAgICAgICAgICAgIGNvbnN0IGhyZWYgPSBsaW5rLmdldEF0dHJpYnV0ZSgnaHJlZicpIHx8ICcnO1xuICAgICAgICAgICAgY29uc3QgbWF0Y2ggPSBocmVmLm1hdGNoKC9zdWJqZWN0XFwvKFxcZCspLyk7XG4gICAgICAgICAgICBpZiAobWF0Y2gpIHtcbiAgICAgICAgICAgICAgICBjb25zdCBpZCA9IG1hdGNoWzFdO1xuICAgICAgICAgICAgICAgIGlmICghbW92aWVzLmZpbmQobSA9PiBtLmlkID09PSBpZCkpIHtcbiAgICAgICAgICAgICAgICAgICAgbW92aWVzLnB1c2goeyBpZCwgdGl0bGU6IGxpbmsuaW5uZXJUZXh0LnRyaW0oKSB8fCAnVW5rbm93bicsIGNvbW1lbnRzOiBbXSwgc3RhdHVzOiAnbGlzdGVkJyB9KTtcbiAgICAgICAgICAgICAgICB9XG4gICAgICAgICAgICB9XG4gICAgICAgICB9KTtcbiAgICAgIH1cblxuICAgICAgY29uc29sZS5sb2coYFtEb3ViYW4gU2NyYXBlcl0gRXh0cmFjdGVkICR7bW92aWVzLmxlbmd0aH0gbW92aWVzIHdpdGggbWV0YWRhdGEuIElEczpgLCBtb3ZpZXMubWFwKG0gPT4gbS5pZCkpO1xuICAgICAgcmV0dXJuIG1vdmllcztcbiAgICB9XG5cbiAgICAvLyAtLS0gTW92aWUgUGFnZSBMb2dpYyAoV29ya2VyKSAtLS1cbiAgICBmdW5jdGlvbiBoYW5kbGVNb3ZpZVBhZ2UoKSB7XG4gICAgICBjaHJvbWUuc3RvcmFnZS5sb2NhbC5nZXQoWydzY3JhcGluZ1N0YXRlJywgJ3NjcmFwaW5nU3RhdHVzJ10sIGFzeW5jIChyZXN1bHQpID0+IHtcbiAgICAgICAgaWYgKHJlc3VsdC5zY3JhcGluZ1N0YXR1cyAhPT0gJ3J1bm5pbmcnKSByZXR1cm47XG4gICAgICAgIGNvbnN0IHN0YXRlID0gcmVzdWx0LnNjcmFwaW5nU3RhdGU7XG4gICAgICAgIFxuICAgICAgICAvLyBPbmx5IHByb2NlZWQgaWYgdGhpcyBpcyB0aGUgXCJhY3RpdmVcIiBtb3ZpZSB3ZSBhcmUgc3VwcG9zZWQgdG8gc2NyYXBlXG4gICAgICAgIGlmIChzdGF0ZSAmJiBzdGF0ZS5zdGF0dXMgPT09ICdhY3RpdmUnICYmIGxvY2F0aW9uLmhyZWYuaW5jbHVkZXMoc3RhdGUubW92aWVJZCkpIHtcbiAgICAgICAgICBjb25zb2xlLmxvZygnV29ya2VyIGFjdGl2ZSBmb3I6Jywgc3RhdGUubW92aWVJZCk7XG4gICAgICAgICAgYXdhaXQgc2xlZXAoMjAwMCk7XG4gICAgICAgICAgcHJvY2Vzc1BhZ2Uoc3RhdGUpO1xuICAgICAgICB9IGVsc2Uge1xuICAgICAgICAgIGNvbnNvbGUubG9nKCdXb3JrZXIgaW5hY3RpdmUgb3IgSUQgbWlzbWF0Y2guJyk7XG4gICAgICAgIH1cbiAgICAgIH0pO1xuICAgIH1cblxuICAgIC8vIC0tLSBMaXN0IFBhZ2UgTG9naWMgKE9yY2hlc3RyYXRvcikgLS0tXG4gICAgYXN5bmMgZnVuY3Rpb24gaGFuZGxlTGlzdFBhZ2UoKSB7XG4gICAgICAgIC8vIENoZWNrIGZvciBwZXJzaXN0ZWQgYXV0by1leHRyYWN0aW9uIHN0YXRlXG4gICAgICAgIGNvbnN0IHN0b3JlZFN0YXRlID0gYXdhaXQgY2hyb21lLnN0b3JhZ2UubG9jYWwuZ2V0KFsnaXNBdXRvRXh0cmFjdGluZycsICdhdXRvRXh0cmFjdFRhcmdldCddKTtcbiAgICAgICAgaWYgKHN0b3JlZFN0YXRlLmlzQXV0b0V4dHJhY3RpbmcgJiYgc3RvcmVkU3RhdGUuYXV0b0V4dHJhY3RUYXJnZXQpIHtcbiAgICAgICAgICAgIGNvbnNvbGUubG9nKCdSZXN0b3JpbmcgYXV0by1leHRyYWN0aW9uIHN0YXRlLi4uJyk7XG4gICAgICAgICAgICBzdGFydEF1dG9FeHRyYWN0aW9uKHN0b3JlZFN0YXRlLmF1dG9FeHRyYWN0VGFyZ2V0KTtcbiAgICAgICAgfVxuXG4gICAgICAgIC8vIE1vbml0b3Igc3RvcmFnZSBmb3IgJ3dvcmtlcl9zdGF0dXMnID0gJ2RvbmUnXG4gICAgICAgIGNocm9tZS5zdG9yYWdlLm9uQ2hhbmdlZC5hZGRMaXN0ZW5lcigoY2hhbmdlcywgYXJlYSkgPT4ge1xuICAgICAgICAgICAgaWYgKGFyZWEgPT09ICdsb2NhbCcgJiYgY2hhbmdlcy53b3JrZXJTdGF0dXMgJiYgY2hhbmdlcy53b3JrZXJTdGF0dXMubmV3VmFsdWUgPT09ICdkb25lJykge1xuICAgICAgICAgICAgICAgIGNvbnNvbGUubG9nKCdXb3JrZXIgZmluaXNoZWQuIENvb2xkb3duIHN0YXJ0aW5nLi4uJyk7XG4gICAgICAgICAgICAgICAgLy8gV29ya2VyIGlzIGRvbmUuIFdlIGFyZSB0aGUgT3JjaGVzdHJhdG9yLiBXZSB3YWl0LCB0aGVuIHRyaWdnZXIgbmV4dC5cbiAgICAgICAgICAgICAgICAvLyBSZXNldCB3b3JrZXIgc3RhdHVzIGltbWVkaWF0ZWx5IHRvIGF2b2lkIGRvdWJsZSB0cmlnZ2VyaW5nXG4gICAgICAgICAgICAgICAgY2hyb21lLnN0b3JhZ2UubG9jYWwuc2V0KHsgd29ya2VyU3RhdHVzOiAnaWRsZScgfSwgKCkgPT4ge1xuICAgICAgICAgICAgICAgICAgICBwcm9jZXNzTmV4dEluUXVldWUoKTtcbiAgICAgICAgICAgICAgICB9KTtcbiAgICAgICAgICAgIH1cbiAgICAgICAgfSk7XG4gICAgfVxuXG4gICAgYXN5bmMgZnVuY3Rpb24gcHJvY2Vzc05leHRJblF1ZXVlKCkge1xuICAgICAgY29uc3QgcmVzdWx0ID0gYXdhaXQgY2hyb21lLnN0b3JhZ2UubG9jYWwuZ2V0KFsnYmF0Y2hRdWV1ZScsICdwcm9jZXNzZWRJZHMnLCAnc2NyYXBpbmdTdGF0dXMnLCAnYmF0Y2hDb25maWcnLCAnc2Vzc2lvblByb2Nlc3NlZENvdW50JywgJ2xhc3RTY3JhcGVUaW1lJ10pO1xuICAgICAgaWYgKHJlc3VsdC5zY3JhcGluZ1N0YXR1cyAhPT0gJ3J1bm5pbmcnKSByZXR1cm47XG5cbiAgICAgIGNvbnN0IHF1ZXVlID0gcmVzdWx0LmJhdGNoUXVldWUgfHwgW107XG4gICAgICBjb25zdCBwcm9jZXNzZWQgPSBuZXcgU2V0KHJlc3VsdC5wcm9jZXNzZWRJZHMgfHwgW10pO1xuICAgICAgXG4gICAgICAvLyBCYXRjaCBDb25maWd1cmF0aW9uIChEZWZhdWx0cylcbiAgICAgIGNvbnN0IGNvbmZpZyA9IHJlc3VsdC5iYXRjaENvbmZpZyB8fCB7IFxuICAgICAgICAgIG1heE1vdmllczogMTAwMCwgXG4gICAgICAgICAgZGVsYXlSYW5nZTogWzMwLCA2MF0gLy8gc2Vjb25kcyBiZXR3ZWVuIG1vdmllc1xuICAgICAgfTtcbiAgICAgIFxuICAgICAgY29uc3Qgc2Vzc2lvbkNvdW50ID0gcmVzdWx0LnNlc3Npb25Qcm9jZXNzZWRDb3VudCB8fCAwO1xuICAgICAgaWYgKHNlc3Npb25Db3VudCA+PSBjb25maWcubWF4TW92aWVzKSB7XG4gICAgICAgICAgcmVwb3J0UHJvZ3Jlc3MoYEJhdGNoIExpbWl0IFJlYWNoZWQhICgke2NvbmZpZy5tYXhNb3ZpZXN9IG1vdmllcykuIFBhdXNpbmcuYCk7XG4gICAgICAgICAgY2hyb21lLnN0b3JhZ2UubG9jYWwuc2V0KHsgc2NyYXBpbmdTdGF0dXM6ICdzdG9wcGVkJyB9KTtcbiAgICAgICAgICByZXR1cm47XG4gICAgICB9XG4gICAgICBcbiAgICAgIGlmIChxdWV1ZS5sZW5ndGggPT09IDApIHtcbiAgICAgICAgcmVwb3J0UHJvZ3Jlc3MoJ0FsbCB0YXNrcyBjb21wbGV0ZWQhJyk7XG4gICAgICAgIGNocm9tZS5zdG9yYWdlLmxvY2FsLnNldCh7IHNjcmFwaW5nU3RhdHVzOiAnc3RvcHBlZCcgfSk7XG4gICAgICAgIHJldHVybjtcbiAgICAgIH1cblxuICAgICAgY29uc3QgbmV4dElkID0gcXVldWVbMF07XG4gICAgICBpZiAocHJvY2Vzc2VkLmhhcyhuZXh0SWQpKSB7XG4gICAgICAgIHF1ZXVlLnNoaWZ0KCk7XG4gICAgICAgIGF3YWl0IGNocm9tZS5zdG9yYWdlLmxvY2FsLnNldCh7IGJhdGNoUXVldWU6IHF1ZXVlIH0pO1xuICAgICAgICBwcm9jZXNzTmV4dEluUXVldWUoKTtcbiAgICAgICAgcmV0dXJuO1xuICAgICAgfVxuXG4gICAgICAvLyAtLS0gQW50aS1TY3JhcGluZyBEZWxheSBTdHJhdGVneSAoSW50ZXItTW92aWUpIC0tLVxuICAgICAgY29uc3Qgbm93ID0gRGF0ZS5ub3coKTtcbiAgICAgIGNvbnN0IGxhc3RUaW1lID0gcmVzdWx0Lmxhc3RTY3JhcGVUaW1lIHx8IDA7XG4gICAgICBjb25zdCBtaW5EZWxheSA9IChjb25maWcuZGVsYXlSYW5nZVswXSB8fCAzMCkgKiAxMDAwO1xuICAgICAgY29uc3QgbWF4RGVsYXkgPSAoY29uZmlnLmRlbGF5UmFuZ2VbMV0gfHwgNjApICogMTAwMDtcbiAgICAgIFxuICAgICAgaWYgKG5vdyAtIGxhc3RUaW1lIDwgbWluRGVsYXkgJiYgbGFzdFRpbWUgIT09IDApIHtcbiAgICAgICAgICBjb25zdCB3YWl0VGltZSA9IE1hdGguZmxvb3IobWluRGVsYXkgKyBNYXRoLnJhbmRvbSgpICogKG1heERlbGF5IC0gbWluRGVsYXkpKTtcbiAgICAgICAgICByZXBvcnRQcm9ncmVzcyhgQ29vbGluZyBkb3duLi4uIFdhaXRpbmcgJHtNYXRoLnJvdW5kKHdhaXRUaW1lLzEwMDApfXMgYmVmb3JlIG5leHQgbW92aWUuYCk7XG4gICAgICAgICAgYXdhaXQgc2xlZXAod2FpdFRpbWUpO1xuICAgICAgICAgIFxuICAgICAgICAgIGNvbnN0IGZyZXNoU3RhdHVzID0gYXdhaXQgY2hyb21lLnN0b3JhZ2UubG9jYWwuZ2V0KFsnc2NyYXBpbmdTdGF0dXMnXSk7XG4gICAgICAgICAgaWYgKGZyZXNoU3RhdHVzLnNjcmFwaW5nU3RhdHVzICE9PSAncnVubmluZycpIHJldHVybjtcbiAgICAgIH1cblxuICAgICAgcmVwb3J0UHJvZ3Jlc3MoYE9wZW5pbmcgTmV4dDogTW92aWUgSUQgJHtuZXh0SWR9YCk7XG4gICAgICBcbiAgICAgIC8vIFNldHVwIFN0YXRlIGZvciB0aGUgV29ya2VyXG4gICAgICBjb25zdCBuZXdTdGF0ZSA9IHtcbiAgICAgICAgc3RhdHVzOiAnYWN0aXZlJyxcbiAgICAgICAgbW92aWVJZDogbmV4dElkLFxuICAgICAgICBtb3ZpZURhdGE6IHsgaWQ6IG5leHRJZCB9LFxuICAgICAgICBtYXhQYWdlczogNSxcbiAgICAgICAgY3VycmVudFBhZ2U6IDAsXG4gICAgICAgIGNvbW1lbnRzOiBbXSBhcyBhbnlbXVxuICAgICAgfTtcblxuICAgICAgYXdhaXQgY2hyb21lLnN0b3JhZ2UubG9jYWwuc2V0KHsgXG4gICAgICAgICAgc2NyYXBpbmdTdGF0ZTogbmV3U3RhdGUsXG4gICAgICAgICAgbGFzdFNjcmFwZVRpbWU6IERhdGUubm93KCksXG4gICAgICAgICAgd29ya2VyU3RhdHVzOiAnd29ya2luZycgLy8gU2lnbmFsIHRoYXQgYSB3b3JrZXIgaXMgYnVzeVxuICAgICAgfSk7XG4gICAgICBcbiAgICAgIC8vIE9QRU4gSU4gTkVXIFRBQiAoTXVsdGktVGFiIEFyY2hpdGVjdHVyZSlcbiAgICAgIGNocm9tZS5ydW50aW1lLnNlbmRNZXNzYWdlKHsgXG4gICAgICAgICAgYWN0aW9uOiAnb3BlblRhYicsIFxuICAgICAgICAgIHVybDogYGh0dHBzOi8vbW92aWUuZG91YmFuLmNvbS9zdWJqZWN0LyR7bmV4dElkfS9gIFxuICAgICAgfSk7XG4gICAgfVxuXG4gICAgZnVuY3Rpb24gcHJvY2Vzc1BhZ2Uoc3RhdGU6IGFueSkge1xuICAgICAgaWYgKGRvY3VtZW50LnRpdGxlLmluY2x1ZGVzKCfnmbvlvZUnKSB8fCBkb2N1bWVudC5xdWVyeVNlbGVjdG9yKCcjY2FwdGNoYV9pbWFnZScpKSB7XG4gICAgICAgIHJlcG9ydFByb2dyZXNzKCdDQVBUQ0hBIGRldGVjdGVkISBQYXVzaW5nLi4uJywgdHJ1ZSk7XG4gICAgICAgIGNocm9tZS5zdG9yYWdlLmxvY2FsLnNldCh7IHNjcmFwaW5nU3RhdHVzOiAncGF1c2VkJyB9KTtcbiAgICAgICAgYWxlcnQoJ1BsZWFzZSBzb2x2ZSB0aGUgY2FwdGNoYSBhbmQgY2xpY2sgUmVzdW1lLicpO1xuICAgICAgICByZXR1cm47XG4gICAgICB9XG5cbiAgICAgIC8vIEV4dHJhY3QgRGV0YWlscyBGaXJzdCAoaWYgb24gc3ViamVjdCBwYWdlKVxuICAgICAgaWYgKCFsb2NhdGlvbi5ocmVmLmluY2x1ZGVzKCcvY29tbWVudHMnKSkge1xuICAgICAgICAgIHNjcmFwZURldGFpbHMoc3RhdGUpO1xuICAgICAgfSBlbHNlIHtcbiAgICAgICAgICBzY3JhcGVDb21tZW50cyhzdGF0ZSk7XG4gICAgICB9XG4gICAgfVxuICAgIFxuICAgIGZ1bmN0aW9uIHNjcmFwZURldGFpbHMoc3RhdGU6IGFueSkge1xuICAgICAgICBjb25zdCBjb250ZXh0ID0gZG9jdW1lbnQ7XG4gICAgICAgIGNvbnNvbGUubG9nKCdTY3JhcGluZyBkZXRhaWxzIGZvcjonLCBzdGF0ZS5tb3ZpZUlkKTtcbiAgICAgICAgXG4gICAgICAgIC8vIC0tLSAxLiBCYXNpYyBJbmZvIC0tLVxuICAgICAgICBzdGF0ZS5tb3ZpZURhdGEuaWQgPSBzdGF0ZS5tb3ZpZUlkOyAvLyBVc2UgJ2lkJyBpbnN0ZWFkIG9mICdfaWQnXG4gICAgICAgIHN0YXRlLm1vdmllRGF0YS5jcmF3bF90aW1lID0gbmV3IERhdGUoKS50b0lTT1N0cmluZygpO1xuICAgICAgICBcbiAgICAgICAgc3RhdGUubW92aWVEYXRhLnRpdGxlID0gZ2V0VGV4dCgnaDEgc3Bhbltwcm9wZXJ0eT1cInY6aXRlbXJldmlld2VkXCJdJywgY29udGV4dCkgfHwgZ2V0VGV4dCgnaDEnLCBjb250ZXh0KTtcbiAgICAgICAgc3RhdGUubW92aWVEYXRhLnJhdGluZyA9IHBhcnNlRmxvYXQoZ2V0VGV4dCgnc3Ryb25nLnJhdGluZ19udW0nLCBjb250ZXh0KSB8fCAnMCcpO1xuICAgICAgICBzdGF0ZS5tb3ZpZURhdGEucmF0aW5nX2NvdW50ID0gcGFyc2VJbnQoZ2V0VGV4dCgnLnJhdGluZ19wZW9wbGUgc3BhbicsIGNvbnRleHQpIHx8ICcwJyk7XG4gICAgICAgIFxuICAgICAgICAvLyBIZWxwZXIgdG8gZ2V0IHRleHQgcHJlc2VydmluZyBuZXdsaW5lc1xuICAgICAgICBjb25zdCBnZXRGb3JtYXR0ZWRUZXh0ID0gKGVsZW1lbnQ6IEVsZW1lbnQgfCBudWxsKTogc3RyaW5nID0+IHtcbiAgICAgICAgICAgIGlmICghZWxlbWVudCkgcmV0dXJuICcnO1xuICAgICAgICAgICAgLy8gQ2xvbmUgdG8gYXZvaWQgbW9kaWZ5aW5nIERPTVxuICAgICAgICAgICAgY29uc3QgY2xvbmUgPSBlbGVtZW50LmNsb25lTm9kZSh0cnVlKSBhcyBIVE1MRWxlbWVudDtcbiAgICAgICAgICAgIC8vIFJlcGxhY2UgPGJyPiB3aXRoIG5ld2xpbmVzXG4gICAgICAgICAgICBjbG9uZS5xdWVyeVNlbGVjdG9yQWxsKCdicicpLmZvckVhY2goYnIgPT4gYnIucmVwbGFjZVdpdGgoJ1xcbicpKTtcbiAgICAgICAgICAgIC8vIFJlbW92ZSBzY3JpcHRzL3N0eWxlc1xuICAgICAgICAgICAgY2xvbmUucXVlcnlTZWxlY3RvckFsbCgnc2NyaXB0LCBzdHlsZScpLmZvckVhY2goZWwgPT4gZWwucmVtb3ZlKCkpO1xuICAgICAgICAgICAgcmV0dXJuIGNsb25lLnRleHRDb250ZW50IHx8ICcnO1xuICAgICAgICB9O1xuXG4gICAgICAgIC8vIFN1bW1hcnk6IFByaW9yaXR5IFN0cmF0ZWd5XG4gICAgICAgIGxldCBzdW1tYXJ5ID0gJyc7XG4gICAgICAgIFxuICAgICAgICAvLyAxLiBDaGVjayBmb3IgSGlkZGVuIEZ1bGwgQ29udGVudCAoZS5nLiBcIlVuZm9sZFwiKVxuICAgICAgICBjb25zdCBoaWRkZW5TdW1tYXJ5RWwgPSBkb2N1bWVudC5xdWVyeVNlbGVjdG9yKCcjbGluay1yZXBvcnQgLmFsbC5oaWRkZW4sICNsaW5rLXJlcG9ydCAuYWxsJyk7XG4gICAgICAgIGlmIChoaWRkZW5TdW1tYXJ5RWwpIHtcbiAgICAgICAgICAgIHN1bW1hcnkgPSBnZXRGb3JtYXR0ZWRUZXh0KGhpZGRlblN1bW1hcnlFbCk7XG4gICAgICAgIH1cbiAgICAgICAgXG4gICAgICAgIC8vIDIuIEZhbGxiYWNrIHRvIFN0YW5kYXJkIHY6c3VtbWFyeVxuICAgICAgICBpZiAoIXN1bW1hcnkudHJpbSgpKSB7XG4gICAgICAgICAgICBjb25zdCB2U3VtbWFyeUVsID0gZG9jdW1lbnQucXVlcnlTZWxlY3Rvcignc3Bhbltwcm9wZXJ0eT1cInY6c3VtbWFyeVwiXScpO1xuICAgICAgICAgICAgaWYgKHZTdW1tYXJ5RWwpIHtcbiAgICAgICAgICAgICAgICBzdW1tYXJ5ID0gZ2V0Rm9ybWF0dGVkVGV4dCh2U3VtbWFyeUVsKTtcbiAgICAgICAgICAgIH1cbiAgICAgICAgfVxuICAgICAgICBcbiAgICAgICAgLy8gMy4gTGFzdCBSZXNvcnQ6IENvbnRhaW5lclxuICAgICAgICBpZiAoIXN1bW1hcnkudHJpbSgpKSB7XG4gICAgICAgICAgICBjb25zdCBjb250YWluZXJFbCA9IGRvY3VtZW50LnF1ZXJ5U2VsZWN0b3IoJyNsaW5rLXJlcG9ydCcpO1xuICAgICAgICAgICAgaWYgKGNvbnRhaW5lckVsKSB7XG4gICAgICAgICAgICAgICAgc3VtbWFyeSA9IGdldEZvcm1hdHRlZFRleHQoY29udGFpbmVyRWwpO1xuICAgICAgICAgICAgfVxuICAgICAgICB9XG5cbiAgICAgICAgLy8gQ2xlYW4gdXAgYnV0IHByZXNlcnZlIHN0cnVjdHVyZVxuICAgICAgICBzdGF0ZS5tb3ZpZURhdGEuc3VtbWFyeSA9IHN1bW1hcnlcbiAgICAgICAgICAgIC5yZXBsYWNlKC/CqeixhueToy9nLCAnJylcbiAgICAgICAgICAgIC5zcGxpdCgnXFxuJylcbiAgICAgICAgICAgIC5tYXAobGluZSA9PiBsaW5lLnRyaW0oKSlcbiAgICAgICAgICAgIC5maWx0ZXIobGluZSA9PiBsaW5lLmxlbmd0aCA+IDApXG4gICAgICAgICAgICAuam9pbignXFxuJyk7IC8vIEtlZXAgcGFyYWdyYXBocyBzZXBhcmF0ZWRcblxuICAgICAgICBcbiAgICAgICAgLy8gLS0tIDIuIEluZm8gQmxvY2sgUGFyc2luZyAoU3RydWN0dXJlZCBET00gVHJhdmVyc2FsKSAtLS1cbiAgICAgICAgY29uc3QgaW5mbyA9IGRvY3VtZW50LmdldEVsZW1lbnRCeUlkKCdpbmZvJyk7XG4gICAgICAgIGlmIChpbmZvKSB7XG4gICAgICAgICAgICAvLyBIZWxwZXI6IEZpbmQgbGFiZWwgYW5kIGV4dHJhY3QgdGV4dCB1bnRpbCBuZXh0IGxhYmVsIG9yIGJyXG4gICAgICAgICAgICBjb25zdCBnZXRJbmZvVGV4dCA9IChsYWJlbDogc3RyaW5nKSA9PiB7XG4gICAgICAgICAgICAgICAgY29uc3QgbGFiZWxzID0gQXJyYXkuZnJvbShpbmZvLnF1ZXJ5U2VsZWN0b3JBbGwoJ3NwYW4ucGwnKSk7XG4gICAgICAgICAgICAgICAgY29uc3QgdGFyZ2V0TGFiZWwgPSBsYWJlbHMuZmluZChlbCA9PiAoZWwgYXMgSFRNTEVsZW1lbnQpLmlubmVyVGV4dC5pbmNsdWRlcyhsYWJlbCkpO1xuICAgICAgICAgICAgICAgIFxuICAgICAgICAgICAgICAgIGlmICghdGFyZ2V0TGFiZWwpIHJldHVybiAnJztcbiAgICAgICAgICAgICAgICBcbiAgICAgICAgICAgICAgICBsZXQgY29udGVudCA9ICcnO1xuICAgICAgICAgICAgICAgIGxldCBuZXh0Tm9kZSA9IHRhcmdldExhYmVsLm5leHRTaWJsaW5nO1xuICAgICAgICAgICAgICAgIFxuICAgICAgICAgICAgICAgIHdoaWxlIChuZXh0Tm9kZSkge1xuICAgICAgICAgICAgICAgICAgICBpZiAobmV4dE5vZGUubm9kZVR5cGUgPT09IE5vZGUuVEVYVF9OT0RFKSB7XG4gICAgICAgICAgICAgICAgICAgICAgICBjb250ZW50ICs9IG5leHROb2RlLnRleHRDb250ZW50O1xuICAgICAgICAgICAgICAgICAgICB9IGVsc2UgaWYgKG5leHROb2RlLm5vZGVUeXBlID09PSBOb2RlLkVMRU1FTlRfTk9ERSkge1xuICAgICAgICAgICAgICAgICAgICAgICAgY29uc3QgZWwgPSBuZXh0Tm9kZSBhcyBIVE1MRWxlbWVudDtcbiAgICAgICAgICAgICAgICAgICAgICAgIGlmIChlbC50YWdOYW1lID09PSAnQlInIHx8IGVsLmNsYXNzTGlzdC5jb250YWlucygncGwnKSkgYnJlYWs7XG4gICAgICAgICAgICAgICAgICAgICAgICBjb250ZW50ICs9IGVsLmlubmVyVGV4dDtcbiAgICAgICAgICAgICAgICAgICAgfVxuICAgICAgICAgICAgICAgICAgICBuZXh0Tm9kZSA9IG5leHROb2RlLm5leHRTaWJsaW5nO1xuICAgICAgICAgICAgICAgIH1cbiAgICAgICAgICAgICAgICByZXR1cm4gY29udGVudC50cmltKCk7XG4gICAgICAgICAgICB9O1xuXG4gICAgICAgICAgICAvLyBIZWxwZXI6IFNwbGl0IGJ5IC8gYW5kIGNsZWFuXG4gICAgICAgICAgICBjb25zdCBzcGxpdEFuZENsZWFuID0gKHRleHQ6IHN0cmluZykgPT4gdGV4dC5zcGxpdCgnLycpLm1hcChzID0+IHMudHJpbSgpKS5maWx0ZXIocyA9PiBzLmxlbmd0aCA+IDApO1xuXG4gICAgICAgICAgICAvLyBEaXJlY3RvcnNcbiAgICAgICAgICAgIHN0YXRlLm1vdmllRGF0YS5kaXJlY3RvcnMgPSBzcGxpdEFuZENsZWFuKGdldEluZm9UZXh0KCflr7zmvJQnKSk7XG4gICAgICAgICAgICBcbiAgICAgICAgICAgIC8vIFdyaXRlcnNcbiAgICAgICAgICAgIHN0YXRlLm1vdmllRGF0YS53cml0ZXJzID0gc3BsaXRBbmRDbGVhbihnZXRJbmZvVGV4dCgn57yW5YmnJykpO1xuICAgICAgICAgICAgXG4gICAgICAgICAgICAvLyBBY3RvcnMgKENhbiBiZSBsb25nLCBjaGVjayBmb3IgXCJhdHRyc1wiIGNsYXNzIGlmIHBsYWluIHRleHQgZmFpbHMpXG4gICAgICAgICAgICBzdGF0ZS5tb3ZpZURhdGEuYWN0b3JzID0gc3BsaXRBbmRDbGVhbihnZXRJbmZvVGV4dCgn5Li75ryUJykpO1xuXG4gICAgICAgICAgICAvLyBSZWdpb25zXG4gICAgICAgICAgICBzdGF0ZS5tb3ZpZURhdGEucmVnaW9ucyA9IHNwbGl0QW5kQ2xlYW4oZ2V0SW5mb1RleHQoJ+WItueJh+WbveWuti/lnLDljLonKSk7XG4gICAgICAgICAgICBcbiAgICAgICAgICAgIC8vIFJlbGVhc2UgRGF0ZXNcbiAgICAgICAgICAgIC8vIERvdWJhbjogMTk5NC0wOS0xMCjlpJrkvKblpJrnlLXlvbHoioIpIC8gMTk5NC0xMC0xNCjnvo7lm70pIC0+IEtlZXAgZnVsbCBzdHJpbmcgb3Igc2ltcGxpZnk/IFVzZXIgYXNrZWQgZm9yIGRhdGVzLlxuICAgICAgICAgICAgLy8gTGV0J3Mga2VlcCB0aGUgZGF0ZSBwYXJ0OiBcIjE5OTQtMDktMTBcIlxuICAgICAgICAgICAgY29uc3QgcmF3RGF0ZXMgPSBzcGxpdEFuZENsZWFuKGdldEluZm9UZXh0KCfkuIrmmKDml6XmnJ8nKSk7XG4gICAgICAgICAgICBzdGF0ZS5tb3ZpZURhdGEucmVsZWFzZV9kYXRlcyA9IHJhd0RhdGVzLm1hcChkID0+IGQuc3BsaXQoJygnKVswXS50cmltKCkpO1xuICAgICAgICAgICAgXG4gICAgICAgICAgICAvLyBSdW50aW1lXG4gICAgICAgICAgICBjb25zdCBydW50aW1lVGV4dCA9IGdldEluZm9UZXh0KCfniYfplb8nKTtcbiAgICAgICAgICAgIGNvbnN0IHJ1bnRpbWVNYXRjaCA9IHJ1bnRpbWVUZXh0Lm1hdGNoKC8oXFxkKykvKTtcbiAgICAgICAgICAgIHN0YXRlLm1vdmllRGF0YS5ydW50aW1lID0gcnVudGltZU1hdGNoID8gcGFyc2VJbnQocnVudGltZU1hdGNoWzFdKSA6IDA7XG4gICAgICAgICAgICBcbiAgICAgICAgICAgIC8vIEFsdGVybmF0ZSBUaXRsZXNcbiAgICAgICAgICAgIHN0YXRlLm1vdmllRGF0YS5hbHRlcm5hdGVfdGl0bGVzID0gc3BsaXRBbmRDbGVhbihnZXRJbmZvVGV4dCgn5Y+I5ZCNJykpO1xuICAgICAgICAgICAgXG4gICAgICAgICAgICAvLyBJTURiIElEXG4gICAgICAgICAgICBzdGF0ZS5tb3ZpZURhdGEuaW1kYl9pZCA9IGdldEluZm9UZXh0KCdJTURiJyk7XG4gICAgICAgICAgICBcbiAgICAgICAgICAgIC8vIEdlbnJlcyAodXNpbmcgc3RydWN0dXJlZCBkYXRhKVxuICAgICAgICAgICAgc3RhdGUubW92aWVEYXRhLmdlbnJlcyA9IEFycmF5LmZyb20oaW5mby5xdWVyeVNlbGVjdG9yQWxsKCdzcGFuW3Byb3BlcnR5PVwidjpnZW5yZVwiXScpKVxuICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgLm1hcChlbCA9PiAoZWwgYXMgSFRNTEVsZW1lbnQpLmlubmVyVGV4dCk7XG4gICAgICAgIH1cblxuICAgICAgICBjb25zb2xlLmxvZygnRGV0YWlscyBzY3JhcGVkOicsIHN0YXRlLm1vdmllRGF0YSk7XG4gICAgICAgIHJlcG9ydFByb2dyZXNzKGBEZXRhaWxzIHNjcmFwZWQgZm9yICR7c3RhdGUubW92aWVEYXRhLnRpdGxlfS4gR29pbmcgdG8gY29tbWVudHMuLi5gKTtcbiAgICAgICAgXG4gICAgICAgIC8vIFNhdmUgc3RhdGUgQkVGT1JFIG5hdmlnYXRpbmdcbiAgICAgICAgY2hyb21lLnN0b3JhZ2UubG9jYWwuc2V0KHsgc2NyYXBpbmdTdGF0ZTogc3RhdGUgfSwgKCkgPT4ge1xuICAgICAgICAgICAgLy8gQWRkIHJhbmRvbSBkZWxheSBiZWZvcmUgbmF2aWdhdGluZyB0byBjb21tZW50c1xuICAgICAgICAgICAgY29uc3QgZGVsYXkgPSAzMDAwICsgTWF0aC5yYW5kb20oKSAqIDQwMDA7XG4gICAgICAgICAgICBzZXRUaW1lb3V0KCgpID0+IHtcbiAgICAgICAgICAgICAgICAvLyBOYXZpZ2F0ZSB0byBjb21tZW50cyBwYWdlXG4gICAgICAgICAgICAgICAgbmF2aWdhdGVUbyhgaHR0cHM6Ly9tb3ZpZS5kb3ViYW4uY29tL3N1YmplY3QvJHtzdGF0ZS5tb3ZpZUlkfS9jb21tZW50cz9zdGF0dXM9UGApO1xuICAgICAgICAgICAgfSwgZGVsYXkpO1xuICAgICAgICB9KTtcbiAgICB9XG5cbiAgICBhc3luYyBmdW5jdGlvbiBzY3JhcGVDb21tZW50cyhzdGF0ZTogYW55KSB7XG4gICAgICAvLyBSZXN0b3JlIG1vdmllRGF0YSBmcm9tIHN0b3JhZ2UgaWYgaXQgd2FzIGxvc3RcbiAgICAgIGlmICghc3RhdGUubW92aWVEYXRhLnRpdGxlIHx8IHN0YXRlLm1vdmllRGF0YS50aXRsZSA9PT0gJ1Vua25vd24nKSB7XG4gICAgICAgICAgY29uc29sZS53YXJuKCdNb3ZpZSBtZXRhZGF0YSBtaXNzaW5nIGluIGNvbW1lbnQgc2NyYXBlLCB1c2luZyBmYWxsYmFjay4nKTtcbiAgICAgICAgICBzdGF0ZS5tb3ZpZURhdGEudGl0bGUgPSBkb2N1bWVudC50aXRsZS5yZXBsYWNlKCcg55+t6K+EJywgJycpO1xuICAgICAgfVxuXG4gICAgICBjb25zdCBjb21tZW50SXRlbXMgPSBkb2N1bWVudC5xdWVyeVNlbGVjdG9yQWxsKCcuY29tbWVudC1pdGVtJyk7XG4gICAgICBpZiAoY29tbWVudEl0ZW1zLmxlbmd0aCA9PT0gMCkge1xuICAgICAgICBhd2FpdCBzbGVlcCgyMDAwKTtcbiAgICAgICAgaWYgKCFkb2N1bWVudC5xdWVyeVNlbGVjdG9yKCcuY29tbWVudC1pdGVtJykpIHtcbiAgICAgICAgICBmaW5pc2hNb3ZpZShzdGF0ZSk7XG4gICAgICAgICAgcmV0dXJuO1xuICAgICAgICB9XG4gICAgICB9XG5cbiAgICAgIGNvbnN0IG5ld0NvbW1lbnRzOiBhbnlbXSA9IFtdO1xuICAgICAgY29tbWVudEl0ZW1zLmZvckVhY2goKGl0ZW0pID0+IHtcbiAgICAgICAgdHJ5IHtcbiAgICAgICAgICBjb25zdCByYXRpbmdTcGFuID0gaXRlbS5xdWVyeVNlbGVjdG9yKCcuY29tbWVudC1pbmZvIHNwYW4ucmF0aW5nJyk7XG4gICAgICAgICAgY29uc3QgcmF0aW5nTWF0Y2ggPSAocmF0aW5nU3Bhbj8uY2xhc3NOYW1lIHx8ICcnKS5tYXRjaCgvYWxsc3RhcihcXGQrKS8pO1xuICAgICAgICAgIGNvbnN0IHVzZXJMaW5rID0gaXRlbS5xdWVyeVNlbGVjdG9yKCcuY29tbWVudC1pbmZvIGEnKTtcbiAgICAgICAgICBjb25zdCB1aWRNYXRjaCA9ICh1c2VyTGluaz8uZ2V0QXR0cmlidXRlKCdocmVmJykgfHwgJycpLm1hdGNoKC9cXC9wZW9wbGVcXC8oW15cXC9dKykvKTtcbiAgICAgICAgICBcbiAgICAgICAgICAvLyBDb21tZW50IElEIChkYXRhLWNpZClcbiAgICAgICAgICBjb25zdCBjaWQgPSBpdGVtLmdldEF0dHJpYnV0ZSgnZGF0YS1jaWQnKSB8fCAnJztcblxuICAgICAgICAgIG5ld0NvbW1lbnRzLnB1c2goe1xuICAgICAgICAgICAgaWQ6IGByZXZpZXdfJHtjaWR9YCwgLy8gVXNlICdpZCcgaW5zdGVhZCBvZiAnX2lkJ1xuICAgICAgICAgICAgbW92aWVfaWQ6IHN0YXRlLm1vdmllSWQsIFxuICAgICAgICAgICAgdXNlcmlkOiB1aWRNYXRjaCA/IHVpZE1hdGNoWzFdIDogJycsIFxuICAgICAgICAgICAgdXNlcm5hbWU6IGdldFRleHQoJy5jb21tZW50LWluZm8gYScsIGl0ZW0pLCBcbiAgICAgICAgICAgIGRhdGU6IGdldFRleHQoJy5jb21tZW50LXRpbWUnLCBpdGVtKS50cmltKCksXG4gICAgICAgICAgICByYXRpbmc6IHJhdGluZ01hdGNoID8gcGFyc2VJbnQocmF0aW5nTWF0Y2hbMV0pIC8gMTAgOiAwLFxuICAgICAgICAgICAgY29udGVudDogZ2V0VGV4dCgnLnNob3J0JywgaXRlbSksXG4gICAgICAgICAgICB2b3RlczogcGFyc2VJbnQoZ2V0VGV4dCgnLnZvdGVzJywgaXRlbSkgfHwgJzAnKSxcbiAgICAgICAgICAgIGNyYXdsX3RpbWU6IG5ldyBEYXRlKCkudG9JU09TdHJpbmcoKVxuICAgICAgICAgIH0pO1xuICAgICAgICB9IGNhdGNoIChlKSB7fVxuICAgICAgfSk7XG5cbiAgICAgIHN0YXRlLmNvbW1lbnRzID0gc3RhdGUuY29tbWVudHMuY29uY2F0KG5ld0NvbW1lbnRzKTtcbiAgICAgIHN0YXRlLmN1cnJlbnRQYWdlKys7XG4gICAgICByZXBvcnRQcm9ncmVzcyhgTW92aWUgJHtzdGF0ZS5tb3ZpZUlkfTogUGFnZSAke3N0YXRlLmN1cnJlbnRQYWdlfS81ICgke3N0YXRlLmNvbW1lbnRzLmxlbmd0aH0gdG90YWwpYCk7XG5cbiAgICAgIGNvbnN0IG5leHRCdG4gPSBkb2N1bWVudC5xdWVyeVNlbGVjdG9yKCdhLm5leHQnKSBhcyBIVE1MQW5jaG9yRWxlbWVudDtcbiAgICAgIGlmIChzdGF0ZS5jdXJyZW50UGFnZSA8IHN0YXRlLm1heFBhZ2VzICYmIG5leHRCdG4pIHtcbiAgICAgICAgY2hyb21lLnN0b3JhZ2UubG9jYWwuc2V0KHsgc2NyYXBpbmdTdGF0ZTogc3RhdGUgfSwgKCkgPT4ge1xuICAgICAgICAgIGNvbnN0IGRlbGF5ID0gMzAwMCArIE1hdGgucmFuZG9tKCkgKiA0MDAwO1xuICAgICAgICAgIHNldFRpbWVvdXQoKCkgPT4ge1xuICAgICAgICAgICAgY29uc3QgaHJlZiA9IG5leHRCdG4uZ2V0QXR0cmlidXRlKCdocmVmJyk7XG4gICAgICAgICAgICBpZiAoaHJlZiAmJiAhaHJlZi5zdGFydHNXaXRoKCdqYXZhc2NyaXB0JykpIHtcbiAgICAgICAgICAgICAgbmF2aWdhdGVUbyhuZXcgVVJMKGhyZWYsIGxvY2F0aW9uLmhyZWYpLmhyZWYpO1xuICAgICAgICAgICAgfSBlbHNlIHtcbiAgICAgICAgICAgICAgbmV4dEJ0bi5jbGljaygpO1xuICAgICAgICAgICAgfVxuICAgICAgICAgIH0sIGRlbGF5KTtcbiAgICAgICAgfSk7XG4gICAgICB9IGVsc2Uge1xuICAgICAgICBmaW5pc2hNb3ZpZShzdGF0ZSk7XG4gICAgICB9XG4gICAgfVxuXG4gICAgZnVuY3Rpb24gZmluaXNoTW92aWUoc3RhdGU6IGFueSkge1xuICAgICAgc3RhdGUubW92aWVEYXRhLmNvbW1lbnRzID0gc3RhdGUuY29tbWVudHM7XG4gICAgICBzdGF0ZS5tb3ZpZURhdGEuc3RhdHVzID0gJ3NjcmFwZWQnOyAvLyBNYXJrIGFzIGZ1bGx5IHNjcmFwZWRcbiAgICAgIGNocm9tZS5zdG9yYWdlLmxvY2FsLmdldChbJ3NjcmFwZWRNb3ZpZXMnLCAnYmF0Y2hRdWV1ZScsICdwcm9jZXNzZWRJZHMnLCAnc2Vzc2lvblByb2Nlc3NlZENvdW50J10sIChyZXN1bHQpID0+IHtcbiAgICAgICAgY29uc3QgbW92aWVzID0gcmVzdWx0LnNjcmFwZWRNb3ZpZXMgfHwgW107XG4gICAgICAgIGNvbnN0IHF1ZXVlID0gcmVzdWx0LmJhdGNoUXVldWUgfHwgW107XG4gICAgICAgIGNvbnN0IHByb2Nlc3NlZCA9IHJlc3VsdC5wcm9jZXNzZWRJZHMgfHwgW107XG4gICAgICAgIGNvbnN0IHNlc3Npb25Db3VudCA9IChyZXN1bHQuc2Vzc2lvblByb2Nlc3NlZENvdW50IHx8IDApICsgMTtcbiAgICAgICAgXG4gICAgICAgIGNvbnN0IGV4aXN0aW5nSW5kZXggPSBtb3ZpZXMuZmluZEluZGV4KChtOiBhbnkpID0+IG0uaWQgPT09IHN0YXRlLm1vdmllSWQpO1xuICAgICAgICBcbiAgICAgICAgaWYgKGV4aXN0aW5nSW5kZXggPiAtMSkge1xuICAgICAgICAgICAgLy8gTWVyZ2UgZXhpc3RpbmcgbWV0YWRhdGEgd2l0aCBuZXcgZGV0YWlsc1xuICAgICAgICAgICAgY29uc3QgZXhpc3RpbmcgPSBtb3ZpZXNbZXhpc3RpbmdJbmRleF07XG4gICAgICAgICAgICBtb3ZpZXNbZXhpc3RpbmdJbmRleF0gPSB7IC4uLmV4aXN0aW5nLCAuLi5zdGF0ZS5tb3ZpZURhdGEgfTsgLy8gVXBkYXRlIHdpdGggbmV3IHNjcmFwZWQgZGV0YWlsc1xuICAgICAgICB9IGVsc2Uge1xuICAgICAgICAgICAgbW92aWVzLnB1c2goc3RhdGUubW92aWVEYXRhKTtcbiAgICAgICAgfVxuXG4gICAgICAgIGNvbnN0IG5ld1F1ZXVlID0gcXVldWUuZmlsdGVyKChpZDogc3RyaW5nKSA9PiBpZCAhPT0gc3RhdGUubW92aWVJZCk7XG4gICAgICAgIHByb2Nlc3NlZC5wdXNoKHN0YXRlLm1vdmllSWQpO1xuXG4gICAgICAgIGNocm9tZS5zdG9yYWdlLmxvY2FsLnNldCh7IFxuICAgICAgICAgIHNjcmFwZWRNb3ZpZXM6IG1vdmllcyxcbiAgICAgICAgICBiYXRjaFF1ZXVlOiBuZXdRdWV1ZSxcbiAgICAgICAgICBwcm9jZXNzZWRJZHM6IHByb2Nlc3NlZCxcbiAgICAgICAgICBzZXNzaW9uUHJvY2Vzc2VkQ291bnQ6IHNlc3Npb25Db3VudCxcbiAgICAgICAgICBzY3JhcGluZ1N0YXRlOiBudWxsLFxuICAgICAgICAgIHdvcmtlclN0YXR1czogJ2RvbmUnIC8vIFNpZ25hbCBPcmNoZXN0cmF0b3IgdGhhdCB3ZSBhcmUgZG9uZVxuICAgICAgICB9LCAoKSA9PiB7XG4gICAgICAgICAgcmVwb3J0UHJvZ3Jlc3MoYFdvcmtlciBmaW5pc2hlZCAke3N0YXRlLm1vdmllSWR9LiBDbG9zaW5nIHRhYi4uLmApO1xuICAgICAgICAgIC8vIENsb3NlIHRoZSB3b3JrZXIgdGFiIGFmdGVyIGEgc2hvcnQgZGVsYXlcbiAgICAgICAgICBzZXRUaW1lb3V0KCgpID0+IHtcbiAgICAgICAgICAgICAgY2hyb21lLnJ1bnRpbWUuc2VuZE1lc3NhZ2UoeyBhY3Rpb246ICdjbG9zZVRhYicgfSk7XG4gICAgICAgICAgfSwgMTAwMCk7XG4gICAgICAgIH0pO1xuICAgICAgfSk7XG4gICAgfVxuXG4gICAgZnVuY3Rpb24gc3RhcnRDb29sZG93bigpIHtcbiAgICAgIGxldCBjb3VudGRvd24gPSAzMCArIE1hdGguZmxvb3IoTWF0aC5yYW5kb20oKSAqIDMwKTtcbiAgICAgIHJlcG9ydFByb2dyZXNzKGBNb3ZpZSBkb25lLiBDb29saW5nIGRvd246ICR7Y291bnRkb3dufXMuLi5gKTtcbiAgICAgIGNvbnN0IHRpbWVyID0gc2V0SW50ZXJ2YWwoKCkgPT4ge1xuICAgICAgICBjb3VudGRvd24tLTtcbiAgICAgICAgaWYgKGNvdW50ZG93biA8PSAwKSB7XG4gICAgICAgICAgY2xlYXJJbnRlcnZhbCh0aW1lcik7XG4gICAgICAgICAgcHJvY2Vzc05leHRJblF1ZXVlKCk7XG4gICAgICAgIH0gZWxzZSBpZiAoY291bnRkb3duICUgNSA9PT0gMCkge1xuICAgICAgICAgIHJlcG9ydFByb2dyZXNzKGBDb29sZG93bjogJHtjb3VudGRvd259cy4uLmApO1xuICAgICAgICB9XG4gICAgICAgIGNocm9tZS5zdG9yYWdlLmxvY2FsLmdldChbJ3NjcmFwaW5nU3RhdHVzJ10sIChyZXMpID0+IHtcbiAgICAgICAgICBpZiAocmVzLnNjcmFwaW5nU3RhdHVzICE9PSAncnVubmluZycpIGNsZWFySW50ZXJ2YWwodGltZXIpO1xuICAgICAgICB9KTtcbiAgICAgIH0sIDEwMDApO1xuICAgIH1cbiAgfSxcbn0pO1xuIiwiKGZ1bmN0aW9uIChnbG9iYWwsIGZhY3RvcnkpIHtcbiAgaWYgKHR5cGVvZiBkZWZpbmUgPT09IFwiZnVuY3Rpb25cIiAmJiBkZWZpbmUuYW1kKSB7XG4gICAgZGVmaW5lKFwid2ViZXh0ZW5zaW9uLXBvbHlmaWxsXCIsIFtcIm1vZHVsZVwiXSwgZmFjdG9yeSk7XG4gIH0gZWxzZSBpZiAodHlwZW9mIGV4cG9ydHMgIT09IFwidW5kZWZpbmVkXCIpIHtcbiAgICBmYWN0b3J5KG1vZHVsZSk7XG4gIH0gZWxzZSB7XG4gICAgdmFyIG1vZCA9IHtcbiAgICAgIGV4cG9ydHM6IHt9XG4gICAgfTtcbiAgICBmYWN0b3J5KG1vZCk7XG4gICAgZ2xvYmFsLmJyb3dzZXIgPSBtb2QuZXhwb3J0cztcbiAgfVxufSkodHlwZW9mIGdsb2JhbFRoaXMgIT09IFwidW5kZWZpbmVkXCIgPyBnbG9iYWxUaGlzIDogdHlwZW9mIHNlbGYgIT09IFwidW5kZWZpbmVkXCIgPyBzZWxmIDogdGhpcywgZnVuY3Rpb24gKG1vZHVsZSkge1xuICAvKiB3ZWJleHRlbnNpb24tcG9seWZpbGwgLSB2MC4xMi4wIC0gVHVlIE1heSAxNCAyMDI0IDE4OjAxOjI5ICovXG4gIC8qIC0qLSBNb2RlOiBpbmRlbnQtdGFicy1tb2RlOiBuaWw7IGpzLWluZGVudC1sZXZlbDogMiAtKi0gKi9cbiAgLyogdmltOiBzZXQgc3RzPTIgc3c9MiBldCB0dz04MDogKi9cbiAgLyogVGhpcyBTb3VyY2UgQ29kZSBGb3JtIGlzIHN1YmplY3QgdG8gdGhlIHRlcm1zIG9mIHRoZSBNb3ppbGxhIFB1YmxpY1xuICAgKiBMaWNlbnNlLCB2LiAyLjAuIElmIGEgY29weSBvZiB0aGUgTVBMIHdhcyBub3QgZGlzdHJpYnV0ZWQgd2l0aCB0aGlzXG4gICAqIGZpbGUsIFlvdSBjYW4gb2J0YWluIG9uZSBhdCBodHRwOi8vbW96aWxsYS5vcmcvTVBMLzIuMC8uICovXG4gIFwidXNlIHN0cmljdFwiO1xuXG4gIGlmICghKGdsb2JhbFRoaXMuY2hyb21lICYmIGdsb2JhbFRoaXMuY2hyb21lLnJ1bnRpbWUgJiYgZ2xvYmFsVGhpcy5jaHJvbWUucnVudGltZS5pZCkpIHtcbiAgICB0aHJvdyBuZXcgRXJyb3IoXCJUaGlzIHNjcmlwdCBzaG91bGQgb25seSBiZSBsb2FkZWQgaW4gYSBicm93c2VyIGV4dGVuc2lvbi5cIik7XG4gIH1cbiAgaWYgKCEoZ2xvYmFsVGhpcy5icm93c2VyICYmIGdsb2JhbFRoaXMuYnJvd3Nlci5ydW50aW1lICYmIGdsb2JhbFRoaXMuYnJvd3Nlci5ydW50aW1lLmlkKSkge1xuICAgIGNvbnN0IENIUk9NRV9TRU5EX01FU1NBR0VfQ0FMTEJBQ0tfTk9fUkVTUE9OU0VfTUVTU0FHRSA9IFwiVGhlIG1lc3NhZ2UgcG9ydCBjbG9zZWQgYmVmb3JlIGEgcmVzcG9uc2Ugd2FzIHJlY2VpdmVkLlwiO1xuXG4gICAgLy8gV3JhcHBpbmcgdGhlIGJ1bGsgb2YgdGhpcyBwb2x5ZmlsbCBpbiBhIG9uZS10aW1lLXVzZSBmdW5jdGlvbiBpcyBhIG1pbm9yXG4gICAgLy8gb3B0aW1pemF0aW9uIGZvciBGaXJlZm94LiBTaW5jZSBTcGlkZXJtb25rZXkgZG9lcyBub3QgZnVsbHkgcGFyc2UgdGhlXG4gICAgLy8gY29udGVudHMgb2YgYSBmdW5jdGlvbiB1bnRpbCB0aGUgZmlyc3QgdGltZSBpdCdzIGNhbGxlZCwgYW5kIHNpbmNlIGl0IHdpbGxcbiAgICAvLyBuZXZlciBhY3R1YWxseSBuZWVkIHRvIGJlIGNhbGxlZCwgdGhpcyBhbGxvd3MgdGhlIHBvbHlmaWxsIHRvIGJlIGluY2x1ZGVkXG4gICAgLy8gaW4gRmlyZWZveCBuZWFybHkgZm9yIGZyZWUuXG4gICAgY29uc3Qgd3JhcEFQSXMgPSBleHRlbnNpb25BUElzID0+IHtcbiAgICAgIC8vIE5PVEU6IGFwaU1ldGFkYXRhIGlzIGFzc29jaWF0ZWQgdG8gdGhlIGNvbnRlbnQgb2YgdGhlIGFwaS1tZXRhZGF0YS5qc29uIGZpbGVcbiAgICAgIC8vIGF0IGJ1aWxkIHRpbWUgYnkgcmVwbGFjaW5nIHRoZSBmb2xsb3dpbmcgXCJpbmNsdWRlXCIgd2l0aCB0aGUgY29udGVudCBvZiB0aGVcbiAgICAgIC8vIEpTT04gZmlsZS5cbiAgICAgIGNvbnN0IGFwaU1ldGFkYXRhID0ge1xuICAgICAgICBcImFsYXJtc1wiOiB7XG4gICAgICAgICAgXCJjbGVhclwiOiB7XG4gICAgICAgICAgICBcIm1pbkFyZ3NcIjogMCxcbiAgICAgICAgICAgIFwibWF4QXJnc1wiOiAxXG4gICAgICAgICAgfSxcbiAgICAgICAgICBcImNsZWFyQWxsXCI6IHtcbiAgICAgICAgICAgIFwibWluQXJnc1wiOiAwLFxuICAgICAgICAgICAgXCJtYXhBcmdzXCI6IDBcbiAgICAgICAgICB9LFxuICAgICAgICAgIFwiZ2V0XCI6IHtcbiAgICAgICAgICAgIFwibWluQXJnc1wiOiAwLFxuICAgICAgICAgICAgXCJtYXhBcmdzXCI6IDFcbiAgICAgICAgICB9LFxuICAgICAgICAgIFwiZ2V0QWxsXCI6IHtcbiAgICAgICAgICAgIFwibWluQXJnc1wiOiAwLFxuICAgICAgICAgICAgXCJtYXhBcmdzXCI6IDBcbiAgICAgICAgICB9XG4gICAgICAgIH0sXG4gICAgICAgIFwiYm9va21hcmtzXCI6IHtcbiAgICAgICAgICBcImNyZWF0ZVwiOiB7XG4gICAgICAgICAgICBcIm1pbkFyZ3NcIjogMSxcbiAgICAgICAgICAgIFwibWF4QXJnc1wiOiAxXG4gICAgICAgICAgfSxcbiAgICAgICAgICBcImdldFwiOiB7XG4gICAgICAgICAgICBcIm1pbkFyZ3NcIjogMSxcbiAgICAgICAgICAgIFwibWF4QXJnc1wiOiAxXG4gICAgICAgICAgfSxcbiAgICAgICAgICBcImdldENoaWxkcmVuXCI6IHtcbiAgICAgICAgICAgIFwibWluQXJnc1wiOiAxLFxuICAgICAgICAgICAgXCJtYXhBcmdzXCI6IDFcbiAgICAgICAgICB9LFxuICAgICAgICAgIFwiZ2V0UmVjZW50XCI6IHtcbiAgICAgICAgICAgIFwibWluQXJnc1wiOiAxLFxuICAgICAgICAgICAgXCJtYXhBcmdzXCI6IDFcbiAgICAgICAgICB9LFxuICAgICAgICAgIFwiZ2V0U3ViVHJlZVwiOiB7XG4gICAgICAgICAgICBcIm1pbkFyZ3NcIjogMSxcbiAgICAgICAgICAgIFwibWF4QXJnc1wiOiAxXG4gICAgICAgICAgfSxcbiAgICAgICAgICBcImdldFRyZWVcIjoge1xuICAgICAgICAgICAgXCJtaW5BcmdzXCI6IDAsXG4gICAgICAgICAgICBcIm1heEFyZ3NcIjogMFxuICAgICAgICAgIH0sXG4gICAgICAgICAgXCJtb3ZlXCI6IHtcbiAgICAgICAgICAgIFwibWluQXJnc1wiOiAyLFxuICAgICAgICAgICAgXCJtYXhBcmdzXCI6IDJcbiAgICAgICAgICB9LFxuICAgICAgICAgIFwicmVtb3ZlXCI6IHtcbiAgICAgICAgICAgIFwibWluQXJnc1wiOiAxLFxuICAgICAgICAgICAgXCJtYXhBcmdzXCI6IDFcbiAgICAgICAgICB9LFxuICAgICAgICAgIFwicmVtb3ZlVHJlZVwiOiB7XG4gICAgICAgICAgICBcIm1pbkFyZ3NcIjogMSxcbiAgICAgICAgICAgIFwibWF4QXJnc1wiOiAxXG4gICAgICAgICAgfSxcbiAgICAgICAgICBcInNlYXJjaFwiOiB7XG4gICAgICAgICAgICBcIm1pbkFyZ3NcIjogMSxcbiAgICAgICAgICAgIFwibWF4QXJnc1wiOiAxXG4gICAgICAgICAgfSxcbiAgICAgICAgICBcInVwZGF0ZVwiOiB7XG4gICAgICAgICAgICBcIm1pbkFyZ3NcIjogMixcbiAgICAgICAgICAgIFwibWF4QXJnc1wiOiAyXG4gICAgICAgICAgfVxuICAgICAgICB9LFxuICAgICAgICBcImJyb3dzZXJBY3Rpb25cIjoge1xuICAgICAgICAgIFwiZGlzYWJsZVwiOiB7XG4gICAgICAgICAgICBcIm1pbkFyZ3NcIjogMCxcbiAgICAgICAgICAgIFwibWF4QXJnc1wiOiAxLFxuICAgICAgICAgICAgXCJmYWxsYmFja1RvTm9DYWxsYmFja1wiOiB0cnVlXG4gICAgICAgICAgfSxcbiAgICAgICAgICBcImVuYWJsZVwiOiB7XG4gICAgICAgICAgICBcIm1pbkFyZ3NcIjogMCxcbiAgICAgICAgICAgIFwibWF4QXJnc1wiOiAxLFxuICAgICAgICAgICAgXCJmYWxsYmFja1RvTm9DYWxsYmFja1wiOiB0cnVlXG4gICAgICAgICAgfSxcbiAgICAgICAgICBcImdldEJhZGdlQmFja2dyb3VuZENvbG9yXCI6IHtcbiAgICAgICAgICAgIFwibWluQXJnc1wiOiAxLFxuICAgICAgICAgICAgXCJtYXhBcmdzXCI6IDFcbiAgICAgICAgICB9LFxuICAgICAgICAgIFwiZ2V0QmFkZ2VUZXh0XCI6IHtcbiAgICAgICAgICAgIFwibWluQXJnc1wiOiAxLFxuICAgICAgICAgICAgXCJtYXhBcmdzXCI6IDFcbiAgICAgICAgICB9LFxuICAgICAgICAgIFwiZ2V0UG9wdXBcIjoge1xuICAgICAgICAgICAgXCJtaW5BcmdzXCI6IDEsXG4gICAgICAgICAgICBcIm1heEFyZ3NcIjogMVxuICAgICAgICAgIH0sXG4gICAgICAgICAgXCJnZXRUaXRsZVwiOiB7XG4gICAgICAgICAgICBcIm1pbkFyZ3NcIjogMSxcbiAgICAgICAgICAgIFwibWF4QXJnc1wiOiAxXG4gICAgICAgICAgfSxcbiAgICAgICAgICBcIm9wZW5Qb3B1cFwiOiB7XG4gICAgICAgICAgICBcIm1pbkFyZ3NcIjogMCxcbiAgICAgICAgICAgIFwibWF4QXJnc1wiOiAwXG4gICAgICAgICAgfSxcbiAgICAgICAgICBcInNldEJhZGdlQmFja2dyb3VuZENvbG9yXCI6IHtcbiAgICAgICAgICAgIFwibWluQXJnc1wiOiAxLFxuICAgICAgICAgICAgXCJtYXhBcmdzXCI6IDEsXG4gICAgICAgICAgICBcImZhbGxiYWNrVG9Ob0NhbGxiYWNrXCI6IHRydWVcbiAgICAgICAgICB9LFxuICAgICAgICAgIFwic2V0QmFkZ2VUZXh0XCI6IHtcbiAgICAgICAgICAgIFwibWluQXJnc1wiOiAxLFxuICAgICAgICAgICAgXCJtYXhBcmdzXCI6IDEsXG4gICAgICAgICAgICBcImZhbGxiYWNrVG9Ob0NhbGxiYWNrXCI6IHRydWVcbiAgICAgICAgICB9LFxuICAgICAgICAgIFwic2V0SWNvblwiOiB7XG4gICAgICAgICAgICBcIm1pbkFyZ3NcIjogMSxcbiAgICAgICAgICAgIFwibWF4QXJnc1wiOiAxXG4gICAgICAgICAgfSxcbiAgICAgICAgICBcInNldFBvcHVwXCI6IHtcbiAgICAgICAgICAgIFwibWluQXJnc1wiOiAxLFxuICAgICAgICAgICAgXCJtYXhBcmdzXCI6IDEsXG4gICAgICAgICAgICBcImZhbGxiYWNrVG9Ob0NhbGxiYWNrXCI6IHRydWVcbiAgICAgICAgICB9LFxuICAgICAgICAgIFwic2V0VGl0bGVcIjoge1xuICAgICAgICAgICAgXCJtaW5BcmdzXCI6IDEsXG4gICAgICAgICAgICBcIm1heEFyZ3NcIjogMSxcbiAgICAgICAgICAgIFwiZmFsbGJhY2tUb05vQ2FsbGJhY2tcIjogdHJ1ZVxuICAgICAgICAgIH1cbiAgICAgICAgfSxcbiAgICAgICAgXCJicm93c2luZ0RhdGFcIjoge1xuICAgICAgICAgIFwicmVtb3ZlXCI6IHtcbiAgICAgICAgICAgIFwibWluQXJnc1wiOiAyLFxuICAgICAgICAgICAgXCJtYXhBcmdzXCI6IDJcbiAgICAgICAgICB9LFxuICAgICAgICAgIFwicmVtb3ZlQ2FjaGVcIjoge1xuICAgICAgICAgICAgXCJtaW5BcmdzXCI6IDEsXG4gICAgICAgICAgICBcIm1heEFyZ3NcIjogMVxuICAgICAgICAgIH0sXG4gICAgICAgICAgXCJyZW1vdmVDb29raWVzXCI6IHtcbiAgICAgICAgICAgIFwibWluQXJnc1wiOiAxLFxuICAgICAgICAgICAgXCJtYXhBcmdzXCI6IDFcbiAgICAgICAgICB9LFxuICAgICAgICAgIFwicmVtb3ZlRG93bmxvYWRzXCI6IHtcbiAgICAgICAgICAgIFwibWluQXJnc1wiOiAxLFxuICAgICAgICAgICAgXCJtYXhBcmdzXCI6IDFcbiAgICAgICAgICB9LFxuICAgICAgICAgIFwicmVtb3ZlRm9ybURhdGFcIjoge1xuICAgICAgICAgICAgXCJtaW5BcmdzXCI6IDEsXG4gICAgICAgICAgICBcIm1heEFyZ3NcIjogMVxuICAgICAgICAgIH0sXG4gICAgICAgICAgXCJyZW1vdmVIaXN0b3J5XCI6IHtcbiAgICAgICAgICAgIFwibWluQXJnc1wiOiAxLFxuICAgICAgICAgICAgXCJtYXhBcmdzXCI6IDFcbiAgICAgICAgICB9LFxuICAgICAgICAgIFwicmVtb3ZlTG9jYWxTdG9yYWdlXCI6IHtcbiAgICAgICAgICAgIFwibWluQXJnc1wiOiAxLFxuICAgICAgICAgICAgXCJtYXhBcmdzXCI6IDFcbiAgICAgICAgICB9LFxuICAgICAgICAgIFwicmVtb3ZlUGFzc3dvcmRzXCI6IHtcbiAgICAgICAgICAgIFwibWluQXJnc1wiOiAxLFxuICAgICAgICAgICAgXCJtYXhBcmdzXCI6IDFcbiAgICAgICAgICB9LFxuICAgICAgICAgIFwicmVtb3ZlUGx1Z2luRGF0YVwiOiB7XG4gICAgICAgICAgICBcIm1pbkFyZ3NcIjogMSxcbiAgICAgICAgICAgIFwibWF4QXJnc1wiOiAxXG4gICAgICAgICAgfSxcbiAgICAgICAgICBcInNldHRpbmdzXCI6IHtcbiAgICAgICAgICAgIFwibWluQXJnc1wiOiAwLFxuICAgICAgICAgICAgXCJtYXhBcmdzXCI6IDBcbiAgICAgICAgICB9XG4gICAgICAgIH0sXG4gICAgICAgIFwiY29tbWFuZHNcIjoge1xuICAgICAgICAgIFwiZ2V0QWxsXCI6IHtcbiAgICAgICAgICAgIFwibWluQXJnc1wiOiAwLFxuICAgICAgICAgICAgXCJtYXhBcmdzXCI6IDBcbiAgICAgICAgICB9XG4gICAgICAgIH0sXG4gICAgICAgIFwiY29udGV4dE1lbnVzXCI6IHtcbiAgICAgICAgICBcInJlbW92ZVwiOiB7XG4gICAgICAgICAgICBcIm1pbkFyZ3NcIjogMSxcbiAgICAgICAgICAgIFwibWF4QXJnc1wiOiAxXG4gICAgICAgICAgfSxcbiAgICAgICAgICBcInJlbW92ZUFsbFwiOiB7XG4gICAgICAgICAgICBcIm1pbkFyZ3NcIjogMCxcbiAgICAgICAgICAgIFwibWF4QXJnc1wiOiAwXG4gICAgICAgICAgfSxcbiAgICAgICAgICBcInVwZGF0ZVwiOiB7XG4gICAgICAgICAgICBcIm1pbkFyZ3NcIjogMixcbiAgICAgICAgICAgIFwibWF4QXJnc1wiOiAyXG4gICAgICAgICAgfVxuICAgICAgICB9LFxuICAgICAgICBcImNvb2tpZXNcIjoge1xuICAgICAgICAgIFwiZ2V0XCI6IHtcbiAgICAgICAgICAgIFwibWluQXJnc1wiOiAxLFxuICAgICAgICAgICAgXCJtYXhBcmdzXCI6IDFcbiAgICAgICAgICB9LFxuICAgICAgICAgIFwiZ2V0QWxsXCI6IHtcbiAgICAgICAgICAgIFwibWluQXJnc1wiOiAxLFxuICAgICAgICAgICAgXCJtYXhBcmdzXCI6IDFcbiAgICAgICAgICB9LFxuICAgICAgICAgIFwiZ2V0QWxsQ29va2llU3RvcmVzXCI6IHtcbiAgICAgICAgICAgIFwibWluQXJnc1wiOiAwLFxuICAgICAgICAgICAgXCJtYXhBcmdzXCI6IDBcbiAgICAgICAgICB9LFxuICAgICAgICAgIFwicmVtb3ZlXCI6IHtcbiAgICAgICAgICAgIFwibWluQXJnc1wiOiAxLFxuICAgICAgICAgICAgXCJtYXhBcmdzXCI6IDFcbiAgICAgICAgICB9LFxuICAgICAgICAgIFwic2V0XCI6IHtcbiAgICAgICAgICAgIFwibWluQXJnc1wiOiAxLFxuICAgICAgICAgICAgXCJtYXhBcmdzXCI6IDFcbiAgICAgICAgICB9XG4gICAgICAgIH0sXG4gICAgICAgIFwiZGV2dG9vbHNcIjoge1xuICAgICAgICAgIFwiaW5zcGVjdGVkV2luZG93XCI6IHtcbiAgICAgICAgICAgIFwiZXZhbFwiOiB7XG4gICAgICAgICAgICAgIFwibWluQXJnc1wiOiAxLFxuICAgICAgICAgICAgICBcIm1heEFyZ3NcIjogMixcbiAgICAgICAgICAgICAgXCJzaW5nbGVDYWxsYmFja0FyZ1wiOiBmYWxzZVxuICAgICAgICAgICAgfVxuICAgICAgICAgIH0sXG4gICAgICAgICAgXCJwYW5lbHNcIjoge1xuICAgICAgICAgICAgXCJjcmVhdGVcIjoge1xuICAgICAgICAgICAgICBcIm1pbkFyZ3NcIjogMyxcbiAgICAgICAgICAgICAgXCJtYXhBcmdzXCI6IDMsXG4gICAgICAgICAgICAgIFwic2luZ2xlQ2FsbGJhY2tBcmdcIjogdHJ1ZVxuICAgICAgICAgICAgfSxcbiAgICAgICAgICAgIFwiZWxlbWVudHNcIjoge1xuICAgICAgICAgICAgICBcImNyZWF0ZVNpZGViYXJQYW5lXCI6IHtcbiAgICAgICAgICAgICAgICBcIm1pbkFyZ3NcIjogMSxcbiAgICAgICAgICAgICAgICBcIm1heEFyZ3NcIjogMVxuICAgICAgICAgICAgICB9XG4gICAgICAgICAgICB9XG4gICAgICAgICAgfVxuICAgICAgICB9LFxuICAgICAgICBcImRvd25sb2Fkc1wiOiB7XG4gICAgICAgICAgXCJjYW5jZWxcIjoge1xuICAgICAgICAgICAgXCJtaW5BcmdzXCI6IDEsXG4gICAgICAgICAgICBcIm1heEFyZ3NcIjogMVxuICAgICAgICAgIH0sXG4gICAgICAgICAgXCJkb3dubG9hZFwiOiB7XG4gICAgICAgICAgICBcIm1pbkFyZ3NcIjogMSxcbiAgICAgICAgICAgIFwibWF4QXJnc1wiOiAxXG4gICAgICAgICAgfSxcbiAgICAgICAgICBcImVyYXNlXCI6IHtcbiAgICAgICAgICAgIFwibWluQXJnc1wiOiAxLFxuICAgICAgICAgICAgXCJtYXhBcmdzXCI6IDFcbiAgICAgICAgICB9LFxuICAgICAgICAgIFwiZ2V0RmlsZUljb25cIjoge1xuICAgICAgICAgICAgXCJtaW5BcmdzXCI6IDEsXG4gICAgICAgICAgICBcIm1heEFyZ3NcIjogMlxuICAgICAgICAgIH0sXG4gICAgICAgICAgXCJvcGVuXCI6IHtcbiAgICAgICAgICAgIFwibWluQXJnc1wiOiAxLFxuICAgICAgICAgICAgXCJtYXhBcmdzXCI6IDEsXG4gICAgICAgICAgICBcImZhbGxiYWNrVG9Ob0NhbGxiYWNrXCI6IHRydWVcbiAgICAgICAgICB9LFxuICAgICAgICAgIFwicGF1c2VcIjoge1xuICAgICAgICAgICAgXCJtaW5BcmdzXCI6IDEsXG4gICAgICAgICAgICBcIm1heEFyZ3NcIjogMVxuICAgICAgICAgIH0sXG4gICAgICAgICAgXCJyZW1vdmVGaWxlXCI6IHtcbiAgICAgICAgICAgIFwibWluQXJnc1wiOiAxLFxuICAgICAgICAgICAgXCJtYXhBcmdzXCI6IDFcbiAgICAgICAgICB9LFxuICAgICAgICAgIFwicmVzdW1lXCI6IHtcbiAgICAgICAgICAgIFwibWluQXJnc1wiOiAxLFxuICAgICAgICAgICAgXCJtYXhBcmdzXCI6IDFcbiAgICAgICAgICB9LFxuICAgICAgICAgIFwic2VhcmNoXCI6IHtcbiAgICAgICAgICAgIFwibWluQXJnc1wiOiAxLFxuICAgICAgICAgICAgXCJtYXhBcmdzXCI6IDFcbiAgICAgICAgICB9LFxuICAgICAgICAgIFwic2hvd1wiOiB7XG4gICAgICAgICAgICBcIm1pbkFyZ3NcIjogMSxcbiAgICAgICAgICAgIFwibWF4QXJnc1wiOiAxLFxuICAgICAgICAgICAgXCJmYWxsYmFja1RvTm9DYWxsYmFja1wiOiB0cnVlXG4gICAgICAgICAgfVxuICAgICAgICB9LFxuICAgICAgICBcImV4dGVuc2lvblwiOiB7XG4gICAgICAgICAgXCJpc0FsbG93ZWRGaWxlU2NoZW1lQWNjZXNzXCI6IHtcbiAgICAgICAgICAgIFwibWluQXJnc1wiOiAwLFxuICAgICAgICAgICAgXCJtYXhBcmdzXCI6IDBcbiAgICAgICAgICB9LFxuICAgICAgICAgIFwiaXNBbGxvd2VkSW5jb2duaXRvQWNjZXNzXCI6IHtcbiAgICAgICAgICAgIFwibWluQXJnc1wiOiAwLFxuICAgICAgICAgICAgXCJtYXhBcmdzXCI6IDBcbiAgICAgICAgICB9XG4gICAgICAgIH0sXG4gICAgICAgIFwiaGlzdG9yeVwiOiB7XG4gICAgICAgICAgXCJhZGRVcmxcIjoge1xuICAgICAgICAgICAgXCJtaW5BcmdzXCI6IDEsXG4gICAgICAgICAgICBcIm1heEFyZ3NcIjogMVxuICAgICAgICAgIH0sXG4gICAgICAgICAgXCJkZWxldGVBbGxcIjoge1xuICAgICAgICAgICAgXCJtaW5BcmdzXCI6IDAsXG4gICAgICAgICAgICBcIm1heEFyZ3NcIjogMFxuICAgICAgICAgIH0sXG4gICAgICAgICAgXCJkZWxldGVSYW5nZVwiOiB7XG4gICAgICAgICAgICBcIm1pbkFyZ3NcIjogMSxcbiAgICAgICAgICAgIFwibWF4QXJnc1wiOiAxXG4gICAgICAgICAgfSxcbiAgICAgICAgICBcImRlbGV0ZVVybFwiOiB7XG4gICAgICAgICAgICBcIm1pbkFyZ3NcIjogMSxcbiAgICAgICAgICAgIFwibWF4QXJnc1wiOiAxXG4gICAgICAgICAgfSxcbiAgICAgICAgICBcImdldFZpc2l0c1wiOiB7XG4gICAgICAgICAgICBcIm1pbkFyZ3NcIjogMSxcbiAgICAgICAgICAgIFwibWF4QXJnc1wiOiAxXG4gICAgICAgICAgfSxcbiAgICAgICAgICBcInNlYXJjaFwiOiB7XG4gICAgICAgICAgICBcIm1pbkFyZ3NcIjogMSxcbiAgICAgICAgICAgIFwibWF4QXJnc1wiOiAxXG4gICAgICAgICAgfVxuICAgICAgICB9LFxuICAgICAgICBcImkxOG5cIjoge1xuICAgICAgICAgIFwiZGV0ZWN0TGFuZ3VhZ2VcIjoge1xuICAgICAgICAgICAgXCJtaW5BcmdzXCI6IDEsXG4gICAgICAgICAgICBcIm1heEFyZ3NcIjogMVxuICAgICAgICAgIH0sXG4gICAgICAgICAgXCJnZXRBY2NlcHRMYW5ndWFnZXNcIjoge1xuICAgICAgICAgICAgXCJtaW5BcmdzXCI6IDAsXG4gICAgICAgICAgICBcIm1heEFyZ3NcIjogMFxuICAgICAgICAgIH1cbiAgICAgICAgfSxcbiAgICAgICAgXCJpZGVudGl0eVwiOiB7XG4gICAgICAgICAgXCJsYXVuY2hXZWJBdXRoRmxvd1wiOiB7XG4gICAgICAgICAgICBcIm1pbkFyZ3NcIjogMSxcbiAgICAgICAgICAgIFwibWF4QXJnc1wiOiAxXG4gICAgICAgICAgfVxuICAgICAgICB9LFxuICAgICAgICBcImlkbGVcIjoge1xuICAgICAgICAgIFwicXVlcnlTdGF0ZVwiOiB7XG4gICAgICAgICAgICBcIm1pbkFyZ3NcIjogMSxcbiAgICAgICAgICAgIFwibWF4QXJnc1wiOiAxXG4gICAgICAgICAgfVxuICAgICAgICB9LFxuICAgICAgICBcIm1hbmFnZW1lbnRcIjoge1xuICAgICAgICAgIFwiZ2V0XCI6IHtcbiAgICAgICAgICAgIFwibWluQXJnc1wiOiAxLFxuICAgICAgICAgICAgXCJtYXhBcmdzXCI6IDFcbiAgICAgICAgICB9LFxuICAgICAgICAgIFwiZ2V0QWxsXCI6IHtcbiAgICAgICAgICAgIFwibWluQXJnc1wiOiAwLFxuICAgICAgICAgICAgXCJtYXhBcmdzXCI6IDBcbiAgICAgICAgICB9LFxuICAgICAgICAgIFwiZ2V0U2VsZlwiOiB7XG4gICAgICAgICAgICBcIm1pbkFyZ3NcIjogMCxcbiAgICAgICAgICAgIFwibWF4QXJnc1wiOiAwXG4gICAgICAgICAgfSxcbiAgICAgICAgICBcInNldEVuYWJsZWRcIjoge1xuICAgICAgICAgICAgXCJtaW5BcmdzXCI6IDIsXG4gICAgICAgICAgICBcIm1heEFyZ3NcIjogMlxuICAgICAgICAgIH0sXG4gICAgICAgICAgXCJ1bmluc3RhbGxTZWxmXCI6IHtcbiAgICAgICAgICAgIFwibWluQXJnc1wiOiAwLFxuICAgICAgICAgICAgXCJtYXhBcmdzXCI6IDFcbiAgICAgICAgICB9XG4gICAgICAgIH0sXG4gICAgICAgIFwibm90aWZpY2F0aW9uc1wiOiB7XG4gICAgICAgICAgXCJjbGVhclwiOiB7XG4gICAgICAgICAgICBcIm1pbkFyZ3NcIjogMSxcbiAgICAgICAgICAgIFwibWF4QXJnc1wiOiAxXG4gICAgICAgICAgfSxcbiAgICAgICAgICBcImNyZWF0ZVwiOiB7XG4gICAgICAgICAgICBcIm1pbkFyZ3NcIjogMSxcbiAgICAgICAgICAgIFwibWF4QXJnc1wiOiAyXG4gICAgICAgICAgfSxcbiAgICAgICAgICBcImdldEFsbFwiOiB7XG4gICAgICAgICAgICBcIm1pbkFyZ3NcIjogMCxcbiAgICAgICAgICAgIFwibWF4QXJnc1wiOiAwXG4gICAgICAgICAgfSxcbiAgICAgICAgICBcImdldFBlcm1pc3Npb25MZXZlbFwiOiB7XG4gICAgICAgICAgICBcIm1pbkFyZ3NcIjogMCxcbiAgICAgICAgICAgIFwibWF4QXJnc1wiOiAwXG4gICAgICAgICAgfSxcbiAgICAgICAgICBcInVwZGF0ZVwiOiB7XG4gICAgICAgICAgICBcIm1pbkFyZ3NcIjogMixcbiAgICAgICAgICAgIFwibWF4QXJnc1wiOiAyXG4gICAgICAgICAgfVxuICAgICAgICB9LFxuICAgICAgICBcInBhZ2VBY3Rpb25cIjoge1xuICAgICAgICAgIFwiZ2V0UG9wdXBcIjoge1xuICAgICAgICAgICAgXCJtaW5BcmdzXCI6IDEsXG4gICAgICAgICAgICBcIm1heEFyZ3NcIjogMVxuICAgICAgICAgIH0sXG4gICAgICAgICAgXCJnZXRUaXRsZVwiOiB7XG4gICAgICAgICAgICBcIm1pbkFyZ3NcIjogMSxcbiAgICAgICAgICAgIFwibWF4QXJnc1wiOiAxXG4gICAgICAgICAgfSxcbiAgICAgICAgICBcImhpZGVcIjoge1xuICAgICAgICAgICAgXCJtaW5BcmdzXCI6IDEsXG4gICAgICAgICAgICBcIm1heEFyZ3NcIjogMSxcbiAgICAgICAgICAgIFwiZmFsbGJhY2tUb05vQ2FsbGJhY2tcIjogdHJ1ZVxuICAgICAgICAgIH0sXG4gICAgICAgICAgXCJzZXRJY29uXCI6IHtcbiAgICAgICAgICAgIFwibWluQXJnc1wiOiAxLFxuICAgICAgICAgICAgXCJtYXhBcmdzXCI6IDFcbiAgICAgICAgICB9LFxuICAgICAgICAgIFwic2V0UG9wdXBcIjoge1xuICAgICAgICAgICAgXCJtaW5BcmdzXCI6IDEsXG4gICAgICAgICAgICBcIm1heEFyZ3NcIjogMSxcbiAgICAgICAgICAgIFwiZmFsbGJhY2tUb05vQ2FsbGJhY2tcIjogdHJ1ZVxuICAgICAgICAgIH0sXG4gICAgICAgICAgXCJzZXRUaXRsZVwiOiB7XG4gICAgICAgICAgICBcIm1pbkFyZ3NcIjogMSxcbiAgICAgICAgICAgIFwibWF4QXJnc1wiOiAxLFxuICAgICAgICAgICAgXCJmYWxsYmFja1RvTm9DYWxsYmFja1wiOiB0cnVlXG4gICAgICAgICAgfSxcbiAgICAgICAgICBcInNob3dcIjoge1xuICAgICAgICAgICAgXCJtaW5BcmdzXCI6IDEsXG4gICAgICAgICAgICBcIm1heEFyZ3NcIjogMSxcbiAgICAgICAgICAgIFwiZmFsbGJhY2tUb05vQ2FsbGJhY2tcIjogdHJ1ZVxuICAgICAgICAgIH1cbiAgICAgICAgfSxcbiAgICAgICAgXCJwZXJtaXNzaW9uc1wiOiB7XG4gICAgICAgICAgXCJjb250YWluc1wiOiB7XG4gICAgICAgICAgICBcIm1pbkFyZ3NcIjogMSxcbiAgICAgICAgICAgIFwibWF4QXJnc1wiOiAxXG4gICAgICAgICAgfSxcbiAgICAgICAgICBcImdldEFsbFwiOiB7XG4gICAgICAgICAgICBcIm1pbkFyZ3NcIjogMCxcbiAgICAgICAgICAgIFwibWF4QXJnc1wiOiAwXG4gICAgICAgICAgfSxcbiAgICAgICAgICBcInJlbW92ZVwiOiB7XG4gICAgICAgICAgICBcIm1pbkFyZ3NcIjogMSxcbiAgICAgICAgICAgIFwibWF4QXJnc1wiOiAxXG4gICAgICAgICAgfSxcbiAgICAgICAgICBcInJlcXVlc3RcIjoge1xuICAgICAgICAgICAgXCJtaW5BcmdzXCI6IDEsXG4gICAgICAgICAgICBcIm1heEFyZ3NcIjogMVxuICAgICAgICAgIH1cbiAgICAgICAgfSxcbiAgICAgICAgXCJydW50aW1lXCI6IHtcbiAgICAgICAgICBcImdldEJhY2tncm91bmRQYWdlXCI6IHtcbiAgICAgICAgICAgIFwibWluQXJnc1wiOiAwLFxuICAgICAgICAgICAgXCJtYXhBcmdzXCI6IDBcbiAgICAgICAgICB9LFxuICAgICAgICAgIFwiZ2V0UGxhdGZvcm1JbmZvXCI6IHtcbiAgICAgICAgICAgIFwibWluQXJnc1wiOiAwLFxuICAgICAgICAgICAgXCJtYXhBcmdzXCI6IDBcbiAgICAgICAgICB9LFxuICAgICAgICAgIFwib3Blbk9wdGlvbnNQYWdlXCI6IHtcbiAgICAgICAgICAgIFwibWluQXJnc1wiOiAwLFxuICAgICAgICAgICAgXCJtYXhBcmdzXCI6IDBcbiAgICAgICAgICB9LFxuICAgICAgICAgIFwicmVxdWVzdFVwZGF0ZUNoZWNrXCI6IHtcbiAgICAgICAgICAgIFwibWluQXJnc1wiOiAwLFxuICAgICAgICAgICAgXCJtYXhBcmdzXCI6IDBcbiAgICAgICAgICB9LFxuICAgICAgICAgIFwic2VuZE1lc3NhZ2VcIjoge1xuICAgICAgICAgICAgXCJtaW5BcmdzXCI6IDEsXG4gICAgICAgICAgICBcIm1heEFyZ3NcIjogM1xuICAgICAgICAgIH0sXG4gICAgICAgICAgXCJzZW5kTmF0aXZlTWVzc2FnZVwiOiB7XG4gICAgICAgICAgICBcIm1pbkFyZ3NcIjogMixcbiAgICAgICAgICAgIFwibWF4QXJnc1wiOiAyXG4gICAgICAgICAgfSxcbiAgICAgICAgICBcInNldFVuaW5zdGFsbFVSTFwiOiB7XG4gICAgICAgICAgICBcIm1pbkFyZ3NcIjogMSxcbiAgICAgICAgICAgIFwibWF4QXJnc1wiOiAxXG4gICAgICAgICAgfVxuICAgICAgICB9LFxuICAgICAgICBcInNlc3Npb25zXCI6IHtcbiAgICAgICAgICBcImdldERldmljZXNcIjoge1xuICAgICAgICAgICAgXCJtaW5BcmdzXCI6IDAsXG4gICAgICAgICAgICBcIm1heEFyZ3NcIjogMVxuICAgICAgICAgIH0sXG4gICAgICAgICAgXCJnZXRSZWNlbnRseUNsb3NlZFwiOiB7XG4gICAgICAgICAgICBcIm1pbkFyZ3NcIjogMCxcbiAgICAgICAgICAgIFwibWF4QXJnc1wiOiAxXG4gICAgICAgICAgfSxcbiAgICAgICAgICBcInJlc3RvcmVcIjoge1xuICAgICAgICAgICAgXCJtaW5BcmdzXCI6IDAsXG4gICAgICAgICAgICBcIm1heEFyZ3NcIjogMVxuICAgICAgICAgIH1cbiAgICAgICAgfSxcbiAgICAgICAgXCJzdG9yYWdlXCI6IHtcbiAgICAgICAgICBcImxvY2FsXCI6IHtcbiAgICAgICAgICAgIFwiY2xlYXJcIjoge1xuICAgICAgICAgICAgICBcIm1pbkFyZ3NcIjogMCxcbiAgICAgICAgICAgICAgXCJtYXhBcmdzXCI6IDBcbiAgICAgICAgICAgIH0sXG4gICAgICAgICAgICBcImdldFwiOiB7XG4gICAgICAgICAgICAgIFwibWluQXJnc1wiOiAwLFxuICAgICAgICAgICAgICBcIm1heEFyZ3NcIjogMVxuICAgICAgICAgICAgfSxcbiAgICAgICAgICAgIFwiZ2V0Qnl0ZXNJblVzZVwiOiB7XG4gICAgICAgICAgICAgIFwibWluQXJnc1wiOiAwLFxuICAgICAgICAgICAgICBcIm1heEFyZ3NcIjogMVxuICAgICAgICAgICAgfSxcbiAgICAgICAgICAgIFwicmVtb3ZlXCI6IHtcbiAgICAgICAgICAgICAgXCJtaW5BcmdzXCI6IDEsXG4gICAgICAgICAgICAgIFwibWF4QXJnc1wiOiAxXG4gICAgICAgICAgICB9LFxuICAgICAgICAgICAgXCJzZXRcIjoge1xuICAgICAgICAgICAgICBcIm1pbkFyZ3NcIjogMSxcbiAgICAgICAgICAgICAgXCJtYXhBcmdzXCI6IDFcbiAgICAgICAgICAgIH1cbiAgICAgICAgICB9LFxuICAgICAgICAgIFwibWFuYWdlZFwiOiB7XG4gICAgICAgICAgICBcImdldFwiOiB7XG4gICAgICAgICAgICAgIFwibWluQXJnc1wiOiAwLFxuICAgICAgICAgICAgICBcIm1heEFyZ3NcIjogMVxuICAgICAgICAgICAgfSxcbiAgICAgICAgICAgIFwiZ2V0Qnl0ZXNJblVzZVwiOiB7XG4gICAgICAgICAgICAgIFwibWluQXJnc1wiOiAwLFxuICAgICAgICAgICAgICBcIm1heEFyZ3NcIjogMVxuICAgICAgICAgICAgfVxuICAgICAgICAgIH0sXG4gICAgICAgICAgXCJzeW5jXCI6IHtcbiAgICAgICAgICAgIFwiY2xlYXJcIjoge1xuICAgICAgICAgICAgICBcIm1pbkFyZ3NcIjogMCxcbiAgICAgICAgICAgICAgXCJtYXhBcmdzXCI6IDBcbiAgICAgICAgICAgIH0sXG4gICAgICAgICAgICBcImdldFwiOiB7XG4gICAgICAgICAgICAgIFwibWluQXJnc1wiOiAwLFxuICAgICAgICAgICAgICBcIm1heEFyZ3NcIjogMVxuICAgICAgICAgICAgfSxcbiAgICAgICAgICAgIFwiZ2V0Qnl0ZXNJblVzZVwiOiB7XG4gICAgICAgICAgICAgIFwibWluQXJnc1wiOiAwLFxuICAgICAgICAgICAgICBcIm1heEFyZ3NcIjogMVxuICAgICAgICAgICAgfSxcbiAgICAgICAgICAgIFwicmVtb3ZlXCI6IHtcbiAgICAgICAgICAgICAgXCJtaW5BcmdzXCI6IDEsXG4gICAgICAgICAgICAgIFwibWF4QXJnc1wiOiAxXG4gICAgICAgICAgICB9LFxuICAgICAgICAgICAgXCJzZXRcIjoge1xuICAgICAgICAgICAgICBcIm1pbkFyZ3NcIjogMSxcbiAgICAgICAgICAgICAgXCJtYXhBcmdzXCI6IDFcbiAgICAgICAgICAgIH1cbiAgICAgICAgICB9XG4gICAgICAgIH0sXG4gICAgICAgIFwidGFic1wiOiB7XG4gICAgICAgICAgXCJjYXB0dXJlVmlzaWJsZVRhYlwiOiB7XG4gICAgICAgICAgICBcIm1pbkFyZ3NcIjogMCxcbiAgICAgICAgICAgIFwibWF4QXJnc1wiOiAyXG4gICAgICAgICAgfSxcbiAgICAgICAgICBcImNyZWF0ZVwiOiB7XG4gICAgICAgICAgICBcIm1pbkFyZ3NcIjogMSxcbiAgICAgICAgICAgIFwibWF4QXJnc1wiOiAxXG4gICAgICAgICAgfSxcbiAgICAgICAgICBcImRldGVjdExhbmd1YWdlXCI6IHtcbiAgICAgICAgICAgIFwibWluQXJnc1wiOiAwLFxuICAgICAgICAgICAgXCJtYXhBcmdzXCI6IDFcbiAgICAgICAgICB9LFxuICAgICAgICAgIFwiZGlzY2FyZFwiOiB7XG4gICAgICAgICAgICBcIm1pbkFyZ3NcIjogMCxcbiAgICAgICAgICAgIFwibWF4QXJnc1wiOiAxXG4gICAgICAgICAgfSxcbiAgICAgICAgICBcImR1cGxpY2F0ZVwiOiB7XG4gICAgICAgICAgICBcIm1pbkFyZ3NcIjogMSxcbiAgICAgICAgICAgIFwibWF4QXJnc1wiOiAxXG4gICAgICAgICAgfSxcbiAgICAgICAgICBcImV4ZWN1dGVTY3JpcHRcIjoge1xuICAgICAgICAgICAgXCJtaW5BcmdzXCI6IDEsXG4gICAgICAgICAgICBcIm1heEFyZ3NcIjogMlxuICAgICAgICAgIH0sXG4gICAgICAgICAgXCJnZXRcIjoge1xuICAgICAgICAgICAgXCJtaW5BcmdzXCI6IDEsXG4gICAgICAgICAgICBcIm1heEFyZ3NcIjogMVxuICAgICAgICAgIH0sXG4gICAgICAgICAgXCJnZXRDdXJyZW50XCI6IHtcbiAgICAgICAgICAgIFwibWluQXJnc1wiOiAwLFxuICAgICAgICAgICAgXCJtYXhBcmdzXCI6IDBcbiAgICAgICAgICB9LFxuICAgICAgICAgIFwiZ2V0Wm9vbVwiOiB7XG4gICAgICAgICAgICBcIm1pbkFyZ3NcIjogMCxcbiAgICAgICAgICAgIFwibWF4QXJnc1wiOiAxXG4gICAgICAgICAgfSxcbiAgICAgICAgICBcImdldFpvb21TZXR0aW5nc1wiOiB7XG4gICAgICAgICAgICBcIm1pbkFyZ3NcIjogMCxcbiAgICAgICAgICAgIFwibWF4QXJnc1wiOiAxXG4gICAgICAgICAgfSxcbiAgICAgICAgICBcImdvQmFja1wiOiB7XG4gICAgICAgICAgICBcIm1pbkFyZ3NcIjogMCxcbiAgICAgICAgICAgIFwibWF4QXJnc1wiOiAxXG4gICAgICAgICAgfSxcbiAgICAgICAgICBcImdvRm9yd2FyZFwiOiB7XG4gICAgICAgICAgICBcIm1pbkFyZ3NcIjogMCxcbiAgICAgICAgICAgIFwibWF4QXJnc1wiOiAxXG4gICAgICAgICAgfSxcbiAgICAgICAgICBcImhpZ2hsaWdodFwiOiB7XG4gICAgICAgICAgICBcIm1pbkFyZ3NcIjogMSxcbiAgICAgICAgICAgIFwibWF4QXJnc1wiOiAxXG4gICAgICAgICAgfSxcbiAgICAgICAgICBcImluc2VydENTU1wiOiB7XG4gICAgICAgICAgICBcIm1pbkFyZ3NcIjogMSxcbiAgICAgICAgICAgIFwibWF4QXJnc1wiOiAyXG4gICAgICAgICAgfSxcbiAgICAgICAgICBcIm1vdmVcIjoge1xuICAgICAgICAgICAgXCJtaW5BcmdzXCI6IDIsXG4gICAgICAgICAgICBcIm1heEFyZ3NcIjogMlxuICAgICAgICAgIH0sXG4gICAgICAgICAgXCJxdWVyeVwiOiB7XG4gICAgICAgICAgICBcIm1pbkFyZ3NcIjogMSxcbiAgICAgICAgICAgIFwibWF4QXJnc1wiOiAxXG4gICAgICAgICAgfSxcbiAgICAgICAgICBcInJlbG9hZFwiOiB7XG4gICAgICAgICAgICBcIm1pbkFyZ3NcIjogMCxcbiAgICAgICAgICAgIFwibWF4QXJnc1wiOiAyXG4gICAgICAgICAgfSxcbiAgICAgICAgICBcInJlbW92ZVwiOiB7XG4gICAgICAgICAgICBcIm1pbkFyZ3NcIjogMSxcbiAgICAgICAgICAgIFwibWF4QXJnc1wiOiAxXG4gICAgICAgICAgfSxcbiAgICAgICAgICBcInJlbW92ZUNTU1wiOiB7XG4gICAgICAgICAgICBcIm1pbkFyZ3NcIjogMSxcbiAgICAgICAgICAgIFwibWF4QXJnc1wiOiAyXG4gICAgICAgICAgfSxcbiAgICAgICAgICBcInNlbmRNZXNzYWdlXCI6IHtcbiAgICAgICAgICAgIFwibWluQXJnc1wiOiAyLFxuICAgICAgICAgICAgXCJtYXhBcmdzXCI6IDNcbiAgICAgICAgICB9LFxuICAgICAgICAgIFwic2V0Wm9vbVwiOiB7XG4gICAgICAgICAgICBcIm1pbkFyZ3NcIjogMSxcbiAgICAgICAgICAgIFwibWF4QXJnc1wiOiAyXG4gICAgICAgICAgfSxcbiAgICAgICAgICBcInNldFpvb21TZXR0aW5nc1wiOiB7XG4gICAgICAgICAgICBcIm1pbkFyZ3NcIjogMSxcbiAgICAgICAgICAgIFwibWF4QXJnc1wiOiAyXG4gICAgICAgICAgfSxcbiAgICAgICAgICBcInVwZGF0ZVwiOiB7XG4gICAgICAgICAgICBcIm1pbkFyZ3NcIjogMSxcbiAgICAgICAgICAgIFwibWF4QXJnc1wiOiAyXG4gICAgICAgICAgfVxuICAgICAgICB9LFxuICAgICAgICBcInRvcFNpdGVzXCI6IHtcbiAgICAgICAgICBcImdldFwiOiB7XG4gICAgICAgICAgICBcIm1pbkFyZ3NcIjogMCxcbiAgICAgICAgICAgIFwibWF4QXJnc1wiOiAwXG4gICAgICAgICAgfVxuICAgICAgICB9LFxuICAgICAgICBcIndlYk5hdmlnYXRpb25cIjoge1xuICAgICAgICAgIFwiZ2V0QWxsRnJhbWVzXCI6IHtcbiAgICAgICAgICAgIFwibWluQXJnc1wiOiAxLFxuICAgICAgICAgICAgXCJtYXhBcmdzXCI6IDFcbiAgICAgICAgICB9LFxuICAgICAgICAgIFwiZ2V0RnJhbWVcIjoge1xuICAgICAgICAgICAgXCJtaW5BcmdzXCI6IDEsXG4gICAgICAgICAgICBcIm1heEFyZ3NcIjogMVxuICAgICAgICAgIH1cbiAgICAgICAgfSxcbiAgICAgICAgXCJ3ZWJSZXF1ZXN0XCI6IHtcbiAgICAgICAgICBcImhhbmRsZXJCZWhhdmlvckNoYW5nZWRcIjoge1xuICAgICAgICAgICAgXCJtaW5BcmdzXCI6IDAsXG4gICAgICAgICAgICBcIm1heEFyZ3NcIjogMFxuICAgICAgICAgIH1cbiAgICAgICAgfSxcbiAgICAgICAgXCJ3aW5kb3dzXCI6IHtcbiAgICAgICAgICBcImNyZWF0ZVwiOiB7XG4gICAgICAgICAgICBcIm1pbkFyZ3NcIjogMCxcbiAgICAgICAgICAgIFwibWF4QXJnc1wiOiAxXG4gICAgICAgICAgfSxcbiAgICAgICAgICBcImdldFwiOiB7XG4gICAgICAgICAgICBcIm1pbkFyZ3NcIjogMSxcbiAgICAgICAgICAgIFwibWF4QXJnc1wiOiAyXG4gICAgICAgICAgfSxcbiAgICAgICAgICBcImdldEFsbFwiOiB7XG4gICAgICAgICAgICBcIm1pbkFyZ3NcIjogMCxcbiAgICAgICAgICAgIFwibWF4QXJnc1wiOiAxXG4gICAgICAgICAgfSxcbiAgICAgICAgICBcImdldEN1cnJlbnRcIjoge1xuICAgICAgICAgICAgXCJtaW5BcmdzXCI6IDAsXG4gICAgICAgICAgICBcIm1heEFyZ3NcIjogMVxuICAgICAgICAgIH0sXG4gICAgICAgICAgXCJnZXRMYXN0Rm9jdXNlZFwiOiB7XG4gICAgICAgICAgICBcIm1pbkFyZ3NcIjogMCxcbiAgICAgICAgICAgIFwibWF4QXJnc1wiOiAxXG4gICAgICAgICAgfSxcbiAgICAgICAgICBcInJlbW92ZVwiOiB7XG4gICAgICAgICAgICBcIm1pbkFyZ3NcIjogMSxcbiAgICAgICAgICAgIFwibWF4QXJnc1wiOiAxXG4gICAgICAgICAgfSxcbiAgICAgICAgICBcInVwZGF0ZVwiOiB7XG4gICAgICAgICAgICBcIm1pbkFyZ3NcIjogMixcbiAgICAgICAgICAgIFwibWF4QXJnc1wiOiAyXG4gICAgICAgICAgfVxuICAgICAgICB9XG4gICAgICB9O1xuICAgICAgaWYgKE9iamVjdC5rZXlzKGFwaU1ldGFkYXRhKS5sZW5ndGggPT09IDApIHtcbiAgICAgICAgdGhyb3cgbmV3IEVycm9yKFwiYXBpLW1ldGFkYXRhLmpzb24gaGFzIG5vdCBiZWVuIGluY2x1ZGVkIGluIGJyb3dzZXItcG9seWZpbGxcIik7XG4gICAgICB9XG5cbiAgICAgIC8qKlxuICAgICAgICogQSBXZWFrTWFwIHN1YmNsYXNzIHdoaWNoIGNyZWF0ZXMgYW5kIHN0b3JlcyBhIHZhbHVlIGZvciBhbnkga2V5IHdoaWNoIGRvZXNcbiAgICAgICAqIG5vdCBleGlzdCB3aGVuIGFjY2Vzc2VkLCBidXQgYmVoYXZlcyBleGFjdGx5IGFzIGFuIG9yZGluYXJ5IFdlYWtNYXBcbiAgICAgICAqIG90aGVyd2lzZS5cbiAgICAgICAqXG4gICAgICAgKiBAcGFyYW0ge2Z1bmN0aW9ufSBjcmVhdGVJdGVtXG4gICAgICAgKiAgICAgICAgQSBmdW5jdGlvbiB3aGljaCB3aWxsIGJlIGNhbGxlZCBpbiBvcmRlciB0byBjcmVhdGUgdGhlIHZhbHVlIGZvciBhbnlcbiAgICAgICAqICAgICAgICBrZXkgd2hpY2ggZG9lcyBub3QgZXhpc3QsIHRoZSBmaXJzdCB0aW1lIGl0IGlzIGFjY2Vzc2VkLiBUaGVcbiAgICAgICAqICAgICAgICBmdW5jdGlvbiByZWNlaXZlcywgYXMgaXRzIG9ubHkgYXJndW1lbnQsIHRoZSBrZXkgYmVpbmcgY3JlYXRlZC5cbiAgICAgICAqL1xuICAgICAgY2xhc3MgRGVmYXVsdFdlYWtNYXAgZXh0ZW5kcyBXZWFrTWFwIHtcbiAgICAgICAgY29uc3RydWN0b3IoY3JlYXRlSXRlbSwgaXRlbXMgPSB1bmRlZmluZWQpIHtcbiAgICAgICAgICBzdXBlcihpdGVtcyk7XG4gICAgICAgICAgdGhpcy5jcmVhdGVJdGVtID0gY3JlYXRlSXRlbTtcbiAgICAgICAgfVxuICAgICAgICBnZXQoa2V5KSB7XG4gICAgICAgICAgaWYgKCF0aGlzLmhhcyhrZXkpKSB7XG4gICAgICAgICAgICB0aGlzLnNldChrZXksIHRoaXMuY3JlYXRlSXRlbShrZXkpKTtcbiAgICAgICAgICB9XG4gICAgICAgICAgcmV0dXJuIHN1cGVyLmdldChrZXkpO1xuICAgICAgICB9XG4gICAgICB9XG5cbiAgICAgIC8qKlxuICAgICAgICogUmV0dXJucyB0cnVlIGlmIHRoZSBnaXZlbiBvYmplY3QgaXMgYW4gb2JqZWN0IHdpdGggYSBgdGhlbmAgbWV0aG9kLCBhbmQgY2FuXG4gICAgICAgKiB0aGVyZWZvcmUgYmUgYXNzdW1lZCB0byBiZWhhdmUgYXMgYSBQcm9taXNlLlxuICAgICAgICpcbiAgICAgICAqIEBwYXJhbSB7Kn0gdmFsdWUgVGhlIHZhbHVlIHRvIHRlc3QuXG4gICAgICAgKiBAcmV0dXJucyB7Ym9vbGVhbn0gVHJ1ZSBpZiB0aGUgdmFsdWUgaXMgdGhlbmFibGUuXG4gICAgICAgKi9cbiAgICAgIGNvbnN0IGlzVGhlbmFibGUgPSB2YWx1ZSA9PiB7XG4gICAgICAgIHJldHVybiB2YWx1ZSAmJiB0eXBlb2YgdmFsdWUgPT09IFwib2JqZWN0XCIgJiYgdHlwZW9mIHZhbHVlLnRoZW4gPT09IFwiZnVuY3Rpb25cIjtcbiAgICAgIH07XG5cbiAgICAgIC8qKlxuICAgICAgICogQ3JlYXRlcyBhbmQgcmV0dXJucyBhIGZ1bmN0aW9uIHdoaWNoLCB3aGVuIGNhbGxlZCwgd2lsbCByZXNvbHZlIG9yIHJlamVjdFxuICAgICAgICogdGhlIGdpdmVuIHByb21pc2UgYmFzZWQgb24gaG93IGl0IGlzIGNhbGxlZDpcbiAgICAgICAqXG4gICAgICAgKiAtIElmLCB3aGVuIGNhbGxlZCwgYGNocm9tZS5ydW50aW1lLmxhc3RFcnJvcmAgY29udGFpbnMgYSBub24tbnVsbCBvYmplY3QsXG4gICAgICAgKiAgIHRoZSBwcm9taXNlIGlzIHJlamVjdGVkIHdpdGggdGhhdCB2YWx1ZS5cbiAgICAgICAqIC0gSWYgdGhlIGZ1bmN0aW9uIGlzIGNhbGxlZCB3aXRoIGV4YWN0bHkgb25lIGFyZ3VtZW50LCB0aGUgcHJvbWlzZSBpc1xuICAgICAgICogICByZXNvbHZlZCB0byB0aGF0IHZhbHVlLlxuICAgICAgICogLSBPdGhlcndpc2UsIHRoZSBwcm9taXNlIGlzIHJlc29sdmVkIHRvIGFuIGFycmF5IGNvbnRhaW5pbmcgYWxsIG9mIHRoZVxuICAgICAgICogICBmdW5jdGlvbidzIGFyZ3VtZW50cy5cbiAgICAgICAqXG4gICAgICAgKiBAcGFyYW0ge29iamVjdH0gcHJvbWlzZVxuICAgICAgICogICAgICAgIEFuIG9iamVjdCBjb250YWluaW5nIHRoZSByZXNvbHV0aW9uIGFuZCByZWplY3Rpb24gZnVuY3Rpb25zIG9mIGFcbiAgICAgICAqICAgICAgICBwcm9taXNlLlxuICAgICAgICogQHBhcmFtIHtmdW5jdGlvbn0gcHJvbWlzZS5yZXNvbHZlXG4gICAgICAgKiAgICAgICAgVGhlIHByb21pc2UncyByZXNvbHV0aW9uIGZ1bmN0aW9uLlxuICAgICAgICogQHBhcmFtIHtmdW5jdGlvbn0gcHJvbWlzZS5yZWplY3RcbiAgICAgICAqICAgICAgICBUaGUgcHJvbWlzZSdzIHJlamVjdGlvbiBmdW5jdGlvbi5cbiAgICAgICAqIEBwYXJhbSB7b2JqZWN0fSBtZXRhZGF0YVxuICAgICAgICogICAgICAgIE1ldGFkYXRhIGFib3V0IHRoZSB3cmFwcGVkIG1ldGhvZCB3aGljaCBoYXMgY3JlYXRlZCB0aGUgY2FsbGJhY2suXG4gICAgICAgKiBAcGFyYW0ge2Jvb2xlYW59IG1ldGFkYXRhLnNpbmdsZUNhbGxiYWNrQXJnXG4gICAgICAgKiAgICAgICAgV2hldGhlciBvciBub3QgdGhlIHByb21pc2UgaXMgcmVzb2x2ZWQgd2l0aCBvbmx5IHRoZSBmaXJzdFxuICAgICAgICogICAgICAgIGFyZ3VtZW50IG9mIHRoZSBjYWxsYmFjaywgYWx0ZXJuYXRpdmVseSBhbiBhcnJheSBvZiBhbGwgdGhlXG4gICAgICAgKiAgICAgICAgY2FsbGJhY2sgYXJndW1lbnRzIGlzIHJlc29sdmVkLiBCeSBkZWZhdWx0LCBpZiB0aGUgY2FsbGJhY2tcbiAgICAgICAqICAgICAgICBmdW5jdGlvbiBpcyBpbnZva2VkIHdpdGggb25seSBhIHNpbmdsZSBhcmd1bWVudCwgdGhhdCB3aWxsIGJlXG4gICAgICAgKiAgICAgICAgcmVzb2x2ZWQgdG8gdGhlIHByb21pc2UsIHdoaWxlIGFsbCBhcmd1bWVudHMgd2lsbCBiZSByZXNvbHZlZCBhc1xuICAgICAgICogICAgICAgIGFuIGFycmF5IGlmIG11bHRpcGxlIGFyZSBnaXZlbi5cbiAgICAgICAqXG4gICAgICAgKiBAcmV0dXJucyB7ZnVuY3Rpb259XG4gICAgICAgKiAgICAgICAgVGhlIGdlbmVyYXRlZCBjYWxsYmFjayBmdW5jdGlvbi5cbiAgICAgICAqL1xuICAgICAgY29uc3QgbWFrZUNhbGxiYWNrID0gKHByb21pc2UsIG1ldGFkYXRhKSA9PiB7XG4gICAgICAgIHJldHVybiAoLi4uY2FsbGJhY2tBcmdzKSA9PiB7XG4gICAgICAgICAgaWYgKGV4dGVuc2lvbkFQSXMucnVudGltZS5sYXN0RXJyb3IpIHtcbiAgICAgICAgICAgIHByb21pc2UucmVqZWN0KG5ldyBFcnJvcihleHRlbnNpb25BUElzLnJ1bnRpbWUubGFzdEVycm9yLm1lc3NhZ2UpKTtcbiAgICAgICAgICB9IGVsc2UgaWYgKG1ldGFkYXRhLnNpbmdsZUNhbGxiYWNrQXJnIHx8IGNhbGxiYWNrQXJncy5sZW5ndGggPD0gMSAmJiBtZXRhZGF0YS5zaW5nbGVDYWxsYmFja0FyZyAhPT0gZmFsc2UpIHtcbiAgICAgICAgICAgIHByb21pc2UucmVzb2x2ZShjYWxsYmFja0FyZ3NbMF0pO1xuICAgICAgICAgIH0gZWxzZSB7XG4gICAgICAgICAgICBwcm9taXNlLnJlc29sdmUoY2FsbGJhY2tBcmdzKTtcbiAgICAgICAgICB9XG4gICAgICAgIH07XG4gICAgICB9O1xuICAgICAgY29uc3QgcGx1cmFsaXplQXJndW1lbnRzID0gbnVtQXJncyA9PiBudW1BcmdzID09IDEgPyBcImFyZ3VtZW50XCIgOiBcImFyZ3VtZW50c1wiO1xuXG4gICAgICAvKipcbiAgICAgICAqIENyZWF0ZXMgYSB3cmFwcGVyIGZ1bmN0aW9uIGZvciBhIG1ldGhvZCB3aXRoIHRoZSBnaXZlbiBuYW1lIGFuZCBtZXRhZGF0YS5cbiAgICAgICAqXG4gICAgICAgKiBAcGFyYW0ge3N0cmluZ30gbmFtZVxuICAgICAgICogICAgICAgIFRoZSBuYW1lIG9mIHRoZSBtZXRob2Qgd2hpY2ggaXMgYmVpbmcgd3JhcHBlZC5cbiAgICAgICAqIEBwYXJhbSB7b2JqZWN0fSBtZXRhZGF0YVxuICAgICAgICogICAgICAgIE1ldGFkYXRhIGFib3V0IHRoZSBtZXRob2QgYmVpbmcgd3JhcHBlZC5cbiAgICAgICAqIEBwYXJhbSB7aW50ZWdlcn0gbWV0YWRhdGEubWluQXJnc1xuICAgICAgICogICAgICAgIFRoZSBtaW5pbXVtIG51bWJlciBvZiBhcmd1bWVudHMgd2hpY2ggbXVzdCBiZSBwYXNzZWQgdG8gdGhlXG4gICAgICAgKiAgICAgICAgZnVuY3Rpb24uIElmIGNhbGxlZCB3aXRoIGZld2VyIHRoYW4gdGhpcyBudW1iZXIgb2YgYXJndW1lbnRzLCB0aGVcbiAgICAgICAqICAgICAgICB3cmFwcGVyIHdpbGwgcmFpc2UgYW4gZXhjZXB0aW9uLlxuICAgICAgICogQHBhcmFtIHtpbnRlZ2VyfSBtZXRhZGF0YS5tYXhBcmdzXG4gICAgICAgKiAgICAgICAgVGhlIG1heGltdW0gbnVtYmVyIG9mIGFyZ3VtZW50cyB3aGljaCBtYXkgYmUgcGFzc2VkIHRvIHRoZVxuICAgICAgICogICAgICAgIGZ1bmN0aW9uLiBJZiBjYWxsZWQgd2l0aCBtb3JlIHRoYW4gdGhpcyBudW1iZXIgb2YgYXJndW1lbnRzLCB0aGVcbiAgICAgICAqICAgICAgICB3cmFwcGVyIHdpbGwgcmFpc2UgYW4gZXhjZXB0aW9uLlxuICAgICAgICogQHBhcmFtIHtib29sZWFufSBtZXRhZGF0YS5zaW5nbGVDYWxsYmFja0FyZ1xuICAgICAgICogICAgICAgIFdoZXRoZXIgb3Igbm90IHRoZSBwcm9taXNlIGlzIHJlc29sdmVkIHdpdGggb25seSB0aGUgZmlyc3RcbiAgICAgICAqICAgICAgICBhcmd1bWVudCBvZiB0aGUgY2FsbGJhY2ssIGFsdGVybmF0aXZlbHkgYW4gYXJyYXkgb2YgYWxsIHRoZVxuICAgICAgICogICAgICAgIGNhbGxiYWNrIGFyZ3VtZW50cyBpcyByZXNvbHZlZC4gQnkgZGVmYXVsdCwgaWYgdGhlIGNhbGxiYWNrXG4gICAgICAgKiAgICAgICAgZnVuY3Rpb24gaXMgaW52b2tlZCB3aXRoIG9ubHkgYSBzaW5nbGUgYXJndW1lbnQsIHRoYXQgd2lsbCBiZVxuICAgICAgICogICAgICAgIHJlc29sdmVkIHRvIHRoZSBwcm9taXNlLCB3aGlsZSBhbGwgYXJndW1lbnRzIHdpbGwgYmUgcmVzb2x2ZWQgYXNcbiAgICAgICAqICAgICAgICBhbiBhcnJheSBpZiBtdWx0aXBsZSBhcmUgZ2l2ZW4uXG4gICAgICAgKlxuICAgICAgICogQHJldHVybnMge2Z1bmN0aW9uKG9iamVjdCwgLi4uKil9XG4gICAgICAgKiAgICAgICBUaGUgZ2VuZXJhdGVkIHdyYXBwZXIgZnVuY3Rpb24uXG4gICAgICAgKi9cbiAgICAgIGNvbnN0IHdyYXBBc3luY0Z1bmN0aW9uID0gKG5hbWUsIG1ldGFkYXRhKSA9PiB7XG4gICAgICAgIHJldHVybiBmdW5jdGlvbiBhc3luY0Z1bmN0aW9uV3JhcHBlcih0YXJnZXQsIC4uLmFyZ3MpIHtcbiAgICAgICAgICBpZiAoYXJncy5sZW5ndGggPCBtZXRhZGF0YS5taW5BcmdzKSB7XG4gICAgICAgICAgICB0aHJvdyBuZXcgRXJyb3IoYEV4cGVjdGVkIGF0IGxlYXN0ICR7bWV0YWRhdGEubWluQXJnc30gJHtwbHVyYWxpemVBcmd1bWVudHMobWV0YWRhdGEubWluQXJncyl9IGZvciAke25hbWV9KCksIGdvdCAke2FyZ3MubGVuZ3RofWApO1xuICAgICAgICAgIH1cbiAgICAgICAgICBpZiAoYXJncy5sZW5ndGggPiBtZXRhZGF0YS5tYXhBcmdzKSB7XG4gICAgICAgICAgICB0aHJvdyBuZXcgRXJyb3IoYEV4cGVjdGVkIGF0IG1vc3QgJHttZXRhZGF0YS5tYXhBcmdzfSAke3BsdXJhbGl6ZUFyZ3VtZW50cyhtZXRhZGF0YS5tYXhBcmdzKX0gZm9yICR7bmFtZX0oKSwgZ290ICR7YXJncy5sZW5ndGh9YCk7XG4gICAgICAgICAgfVxuICAgICAgICAgIHJldHVybiBuZXcgUHJvbWlzZSgocmVzb2x2ZSwgcmVqZWN0KSA9PiB7XG4gICAgICAgICAgICBpZiAobWV0YWRhdGEuZmFsbGJhY2tUb05vQ2FsbGJhY2spIHtcbiAgICAgICAgICAgICAgLy8gVGhpcyBBUEkgbWV0aG9kIGhhcyBjdXJyZW50bHkgbm8gY2FsbGJhY2sgb24gQ2hyb21lLCBidXQgaXQgcmV0dXJuIGEgcHJvbWlzZSBvbiBGaXJlZm94LFxuICAgICAgICAgICAgICAvLyBhbmQgc28gdGhlIHBvbHlmaWxsIHdpbGwgdHJ5IHRvIGNhbGwgaXQgd2l0aCBhIGNhbGxiYWNrIGZpcnN0LCBhbmQgaXQgd2lsbCBmYWxsYmFja1xuICAgICAgICAgICAgICAvLyB0byBub3QgcGFzc2luZyB0aGUgY2FsbGJhY2sgaWYgdGhlIGZpcnN0IGNhbGwgZmFpbHMuXG4gICAgICAgICAgICAgIHRyeSB7XG4gICAgICAgICAgICAgICAgdGFyZ2V0W25hbWVdKC4uLmFyZ3MsIG1ha2VDYWxsYmFjayh7XG4gICAgICAgICAgICAgICAgICByZXNvbHZlLFxuICAgICAgICAgICAgICAgICAgcmVqZWN0XG4gICAgICAgICAgICAgICAgfSwgbWV0YWRhdGEpKTtcbiAgICAgICAgICAgICAgfSBjYXRjaCAoY2JFcnJvcikge1xuICAgICAgICAgICAgICAgIGNvbnNvbGUud2FybihgJHtuYW1lfSBBUEkgbWV0aG9kIGRvZXNuJ3Qgc2VlbSB0byBzdXBwb3J0IHRoZSBjYWxsYmFjayBwYXJhbWV0ZXIsIGAgKyBcImZhbGxpbmcgYmFjayB0byBjYWxsIGl0IHdpdGhvdXQgYSBjYWxsYmFjazogXCIsIGNiRXJyb3IpO1xuICAgICAgICAgICAgICAgIHRhcmdldFtuYW1lXSguLi5hcmdzKTtcblxuICAgICAgICAgICAgICAgIC8vIFVwZGF0ZSB0aGUgQVBJIG1ldGhvZCBtZXRhZGF0YSwgc28gdGhhdCB0aGUgbmV4dCBBUEkgY2FsbHMgd2lsbCBub3QgdHJ5IHRvXG4gICAgICAgICAgICAgICAgLy8gdXNlIHRoZSB1bnN1cHBvcnRlZCBjYWxsYmFjayBhbnltb3JlLlxuICAgICAgICAgICAgICAgIG1ldGFkYXRhLmZhbGxiYWNrVG9Ob0NhbGxiYWNrID0gZmFsc2U7XG4gICAgICAgICAgICAgICAgbWV0YWRhdGEubm9DYWxsYmFjayA9IHRydWU7XG4gICAgICAgICAgICAgICAgcmVzb2x2ZSgpO1xuICAgICAgICAgICAgICB9XG4gICAgICAgICAgICB9IGVsc2UgaWYgKG1ldGFkYXRhLm5vQ2FsbGJhY2spIHtcbiAgICAgICAgICAgICAgdGFyZ2V0W25hbWVdKC4uLmFyZ3MpO1xuICAgICAgICAgICAgICByZXNvbHZlKCk7XG4gICAgICAgICAgICB9IGVsc2Uge1xuICAgICAgICAgICAgICB0YXJnZXRbbmFtZV0oLi4uYXJncywgbWFrZUNhbGxiYWNrKHtcbiAgICAgICAgICAgICAgICByZXNvbHZlLFxuICAgICAgICAgICAgICAgIHJlamVjdFxuICAgICAgICAgICAgICB9LCBtZXRhZGF0YSkpO1xuICAgICAgICAgICAgfVxuICAgICAgICAgIH0pO1xuICAgICAgICB9O1xuICAgICAgfTtcblxuICAgICAgLyoqXG4gICAgICAgKiBXcmFwcyBhbiBleGlzdGluZyBtZXRob2Qgb2YgdGhlIHRhcmdldCBvYmplY3QsIHNvIHRoYXQgY2FsbHMgdG8gaXQgYXJlXG4gICAgICAgKiBpbnRlcmNlcHRlZCBieSB0aGUgZ2l2ZW4gd3JhcHBlciBmdW5jdGlvbi4gVGhlIHdyYXBwZXIgZnVuY3Rpb24gcmVjZWl2ZXMsXG4gICAgICAgKiBhcyBpdHMgZmlyc3QgYXJndW1lbnQsIHRoZSBvcmlnaW5hbCBgdGFyZ2V0YCBvYmplY3QsIGZvbGxvd2VkIGJ5IGVhY2ggb2ZcbiAgICAgICAqIHRoZSBhcmd1bWVudHMgcGFzc2VkIHRvIHRoZSBvcmlnaW5hbCBtZXRob2QuXG4gICAgICAgKlxuICAgICAgICogQHBhcmFtIHtvYmplY3R9IHRhcmdldFxuICAgICAgICogICAgICAgIFRoZSBvcmlnaW5hbCB0YXJnZXQgb2JqZWN0IHRoYXQgdGhlIHdyYXBwZWQgbWV0aG9kIGJlbG9uZ3MgdG8uXG4gICAgICAgKiBAcGFyYW0ge2Z1bmN0aW9ufSBtZXRob2RcbiAgICAgICAqICAgICAgICBUaGUgbWV0aG9kIGJlaW5nIHdyYXBwZWQuIFRoaXMgaXMgdXNlZCBhcyB0aGUgdGFyZ2V0IG9mIHRoZSBQcm94eVxuICAgICAgICogICAgICAgIG9iamVjdCB3aGljaCBpcyBjcmVhdGVkIHRvIHdyYXAgdGhlIG1ldGhvZC5cbiAgICAgICAqIEBwYXJhbSB7ZnVuY3Rpb259IHdyYXBwZXJcbiAgICAgICAqICAgICAgICBUaGUgd3JhcHBlciBmdW5jdGlvbiB3aGljaCBpcyBjYWxsZWQgaW4gcGxhY2Ugb2YgYSBkaXJlY3QgaW52b2NhdGlvblxuICAgICAgICogICAgICAgIG9mIHRoZSB3cmFwcGVkIG1ldGhvZC5cbiAgICAgICAqXG4gICAgICAgKiBAcmV0dXJucyB7UHJveHk8ZnVuY3Rpb24+fVxuICAgICAgICogICAgICAgIEEgUHJveHkgb2JqZWN0IGZvciB0aGUgZ2l2ZW4gbWV0aG9kLCB3aGljaCBpbnZva2VzIHRoZSBnaXZlbiB3cmFwcGVyXG4gICAgICAgKiAgICAgICAgbWV0aG9kIGluIGl0cyBwbGFjZS5cbiAgICAgICAqL1xuICAgICAgY29uc3Qgd3JhcE1ldGhvZCA9ICh0YXJnZXQsIG1ldGhvZCwgd3JhcHBlcikgPT4ge1xuICAgICAgICByZXR1cm4gbmV3IFByb3h5KG1ldGhvZCwge1xuICAgICAgICAgIGFwcGx5KHRhcmdldE1ldGhvZCwgdGhpc09iaiwgYXJncykge1xuICAgICAgICAgICAgcmV0dXJuIHdyYXBwZXIuY2FsbCh0aGlzT2JqLCB0YXJnZXQsIC4uLmFyZ3MpO1xuICAgICAgICAgIH1cbiAgICAgICAgfSk7XG4gICAgICB9O1xuICAgICAgbGV0IGhhc093blByb3BlcnR5ID0gRnVuY3Rpb24uY2FsbC5iaW5kKE9iamVjdC5wcm90b3R5cGUuaGFzT3duUHJvcGVydHkpO1xuXG4gICAgICAvKipcbiAgICAgICAqIFdyYXBzIGFuIG9iamVjdCBpbiBhIFByb3h5IHdoaWNoIGludGVyY2VwdHMgYW5kIHdyYXBzIGNlcnRhaW4gbWV0aG9kc1xuICAgICAgICogYmFzZWQgb24gdGhlIGdpdmVuIGB3cmFwcGVyc2AgYW5kIGBtZXRhZGF0YWAgb2JqZWN0cy5cbiAgICAgICAqXG4gICAgICAgKiBAcGFyYW0ge29iamVjdH0gdGFyZ2V0XG4gICAgICAgKiAgICAgICAgVGhlIHRhcmdldCBvYmplY3QgdG8gd3JhcC5cbiAgICAgICAqXG4gICAgICAgKiBAcGFyYW0ge29iamVjdH0gW3dyYXBwZXJzID0ge31dXG4gICAgICAgKiAgICAgICAgQW4gb2JqZWN0IHRyZWUgY29udGFpbmluZyB3cmFwcGVyIGZ1bmN0aW9ucyBmb3Igc3BlY2lhbCBjYXNlcy4gQW55XG4gICAgICAgKiAgICAgICAgZnVuY3Rpb24gcHJlc2VudCBpbiB0aGlzIG9iamVjdCB0cmVlIGlzIGNhbGxlZCBpbiBwbGFjZSBvZiB0aGVcbiAgICAgICAqICAgICAgICBtZXRob2QgaW4gdGhlIHNhbWUgbG9jYXRpb24gaW4gdGhlIGB0YXJnZXRgIG9iamVjdCB0cmVlLiBUaGVzZVxuICAgICAgICogICAgICAgIHdyYXBwZXIgbWV0aG9kcyBhcmUgaW52b2tlZCBhcyBkZXNjcmliZWQgaW4ge0BzZWUgd3JhcE1ldGhvZH0uXG4gICAgICAgKlxuICAgICAgICogQHBhcmFtIHtvYmplY3R9IFttZXRhZGF0YSA9IHt9XVxuICAgICAgICogICAgICAgIEFuIG9iamVjdCB0cmVlIGNvbnRhaW5pbmcgbWV0YWRhdGEgdXNlZCB0byBhdXRvbWF0aWNhbGx5IGdlbmVyYXRlXG4gICAgICAgKiAgICAgICAgUHJvbWlzZS1iYXNlZCB3cmFwcGVyIGZ1bmN0aW9ucyBmb3IgYXN5bmNocm9ub3VzLiBBbnkgZnVuY3Rpb24gaW5cbiAgICAgICAqICAgICAgICB0aGUgYHRhcmdldGAgb2JqZWN0IHRyZWUgd2hpY2ggaGFzIGEgY29ycmVzcG9uZGluZyBtZXRhZGF0YSBvYmplY3RcbiAgICAgICAqICAgICAgICBpbiB0aGUgc2FtZSBsb2NhdGlvbiBpbiB0aGUgYG1ldGFkYXRhYCB0cmVlIGlzIHJlcGxhY2VkIHdpdGggYW5cbiAgICAgICAqICAgICAgICBhdXRvbWF0aWNhbGx5LWdlbmVyYXRlZCB3cmFwcGVyIGZ1bmN0aW9uLCBhcyBkZXNjcmliZWQgaW5cbiAgICAgICAqICAgICAgICB7QHNlZSB3cmFwQXN5bmNGdW5jdGlvbn1cbiAgICAgICAqXG4gICAgICAgKiBAcmV0dXJucyB7UHJveHk8b2JqZWN0Pn1cbiAgICAgICAqL1xuICAgICAgY29uc3Qgd3JhcE9iamVjdCA9ICh0YXJnZXQsIHdyYXBwZXJzID0ge30sIG1ldGFkYXRhID0ge30pID0+IHtcbiAgICAgICAgbGV0IGNhY2hlID0gT2JqZWN0LmNyZWF0ZShudWxsKTtcbiAgICAgICAgbGV0IGhhbmRsZXJzID0ge1xuICAgICAgICAgIGhhcyhwcm94eVRhcmdldCwgcHJvcCkge1xuICAgICAgICAgICAgcmV0dXJuIHByb3AgaW4gdGFyZ2V0IHx8IHByb3AgaW4gY2FjaGU7XG4gICAgICAgICAgfSxcbiAgICAgICAgICBnZXQocHJveHlUYXJnZXQsIHByb3AsIHJlY2VpdmVyKSB7XG4gICAgICAgICAgICBpZiAocHJvcCBpbiBjYWNoZSkge1xuICAgICAgICAgICAgICByZXR1cm4gY2FjaGVbcHJvcF07XG4gICAgICAgICAgICB9XG4gICAgICAgICAgICBpZiAoIShwcm9wIGluIHRhcmdldCkpIHtcbiAgICAgICAgICAgICAgcmV0dXJuIHVuZGVmaW5lZDtcbiAgICAgICAgICAgIH1cbiAgICAgICAgICAgIGxldCB2YWx1ZSA9IHRhcmdldFtwcm9wXTtcbiAgICAgICAgICAgIGlmICh0eXBlb2YgdmFsdWUgPT09IFwiZnVuY3Rpb25cIikge1xuICAgICAgICAgICAgICAvLyBUaGlzIGlzIGEgbWV0aG9kIG9uIHRoZSB1bmRlcmx5aW5nIG9iamVjdC4gQ2hlY2sgaWYgd2UgbmVlZCB0byBkb1xuICAgICAgICAgICAgICAvLyBhbnkgd3JhcHBpbmcuXG5cbiAgICAgICAgICAgICAgaWYgKHR5cGVvZiB3cmFwcGVyc1twcm9wXSA9PT0gXCJmdW5jdGlvblwiKSB7XG4gICAgICAgICAgICAgICAgLy8gV2UgaGF2ZSBhIHNwZWNpYWwtY2FzZSB3cmFwcGVyIGZvciB0aGlzIG1ldGhvZC5cbiAgICAgICAgICAgICAgICB2YWx1ZSA9IHdyYXBNZXRob2QodGFyZ2V0LCB0YXJnZXRbcHJvcF0sIHdyYXBwZXJzW3Byb3BdKTtcbiAgICAgICAgICAgICAgfSBlbHNlIGlmIChoYXNPd25Qcm9wZXJ0eShtZXRhZGF0YSwgcHJvcCkpIHtcbiAgICAgICAgICAgICAgICAvLyBUaGlzIGlzIGFuIGFzeW5jIG1ldGhvZCB0aGF0IHdlIGhhdmUgbWV0YWRhdGEgZm9yLiBDcmVhdGUgYVxuICAgICAgICAgICAgICAgIC8vIFByb21pc2Ugd3JhcHBlciBmb3IgaXQuXG4gICAgICAgICAgICAgICAgbGV0IHdyYXBwZXIgPSB3cmFwQXN5bmNGdW5jdGlvbihwcm9wLCBtZXRhZGF0YVtwcm9wXSk7XG4gICAgICAgICAgICAgICAgdmFsdWUgPSB3cmFwTWV0aG9kKHRhcmdldCwgdGFyZ2V0W3Byb3BdLCB3cmFwcGVyKTtcbiAgICAgICAgICAgICAgfSBlbHNlIHtcbiAgICAgICAgICAgICAgICAvLyBUaGlzIGlzIGEgbWV0aG9kIHRoYXQgd2UgZG9uJ3Qga25vdyBvciBjYXJlIGFib3V0LiBSZXR1cm4gdGhlXG4gICAgICAgICAgICAgICAgLy8gb3JpZ2luYWwgbWV0aG9kLCBib3VuZCB0byB0aGUgdW5kZXJseWluZyBvYmplY3QuXG4gICAgICAgICAgICAgICAgdmFsdWUgPSB2YWx1ZS5iaW5kKHRhcmdldCk7XG4gICAgICAgICAgICAgIH1cbiAgICAgICAgICAgIH0gZWxzZSBpZiAodHlwZW9mIHZhbHVlID09PSBcIm9iamVjdFwiICYmIHZhbHVlICE9PSBudWxsICYmIChoYXNPd25Qcm9wZXJ0eSh3cmFwcGVycywgcHJvcCkgfHwgaGFzT3duUHJvcGVydHkobWV0YWRhdGEsIHByb3ApKSkge1xuICAgICAgICAgICAgICAvLyBUaGlzIGlzIGFuIG9iamVjdCB0aGF0IHdlIG5lZWQgdG8gZG8gc29tZSB3cmFwcGluZyBmb3IgdGhlIGNoaWxkcmVuXG4gICAgICAgICAgICAgIC8vIG9mLiBDcmVhdGUgYSBzdWItb2JqZWN0IHdyYXBwZXIgZm9yIGl0IHdpdGggdGhlIGFwcHJvcHJpYXRlIGNoaWxkXG4gICAgICAgICAgICAgIC8vIG1ldGFkYXRhLlxuICAgICAgICAgICAgICB2YWx1ZSA9IHdyYXBPYmplY3QodmFsdWUsIHdyYXBwZXJzW3Byb3BdLCBtZXRhZGF0YVtwcm9wXSk7XG4gICAgICAgICAgICB9IGVsc2UgaWYgKGhhc093blByb3BlcnR5KG1ldGFkYXRhLCBcIipcIikpIHtcbiAgICAgICAgICAgICAgLy8gV3JhcCBhbGwgcHJvcGVydGllcyBpbiAqIG5hbWVzcGFjZS5cbiAgICAgICAgICAgICAgdmFsdWUgPSB3cmFwT2JqZWN0KHZhbHVlLCB3cmFwcGVyc1twcm9wXSwgbWV0YWRhdGFbXCIqXCJdKTtcbiAgICAgICAgICAgIH0gZWxzZSB7XG4gICAgICAgICAgICAgIC8vIFdlIGRvbid0IG5lZWQgdG8gZG8gYW55IHdyYXBwaW5nIGZvciB0aGlzIHByb3BlcnR5LFxuICAgICAgICAgICAgICAvLyBzbyBqdXN0IGZvcndhcmQgYWxsIGFjY2VzcyB0byB0aGUgdW5kZXJseWluZyBvYmplY3QuXG4gICAgICAgICAgICAgIE9iamVjdC5kZWZpbmVQcm9wZXJ0eShjYWNoZSwgcHJvcCwge1xuICAgICAgICAgICAgICAgIGNvbmZpZ3VyYWJsZTogdHJ1ZSxcbiAgICAgICAgICAgICAgICBlbnVtZXJhYmxlOiB0cnVlLFxuICAgICAgICAgICAgICAgIGdldCgpIHtcbiAgICAgICAgICAgICAgICAgIHJldHVybiB0YXJnZXRbcHJvcF07XG4gICAgICAgICAgICAgICAgfSxcbiAgICAgICAgICAgICAgICBzZXQodmFsdWUpIHtcbiAgICAgICAgICAgICAgICAgIHRhcmdldFtwcm9wXSA9IHZhbHVlO1xuICAgICAgICAgICAgICAgIH1cbiAgICAgICAgICAgICAgfSk7XG4gICAgICAgICAgICAgIHJldHVybiB2YWx1ZTtcbiAgICAgICAgICAgIH1cbiAgICAgICAgICAgIGNhY2hlW3Byb3BdID0gdmFsdWU7XG4gICAgICAgICAgICByZXR1cm4gdmFsdWU7XG4gICAgICAgICAgfSxcbiAgICAgICAgICBzZXQocHJveHlUYXJnZXQsIHByb3AsIHZhbHVlLCByZWNlaXZlcikge1xuICAgICAgICAgICAgaWYgKHByb3AgaW4gY2FjaGUpIHtcbiAgICAgICAgICAgICAgY2FjaGVbcHJvcF0gPSB2YWx1ZTtcbiAgICAgICAgICAgIH0gZWxzZSB7XG4gICAgICAgICAgICAgIHRhcmdldFtwcm9wXSA9IHZhbHVlO1xuICAgICAgICAgICAgfVxuICAgICAgICAgICAgcmV0dXJuIHRydWU7XG4gICAgICAgICAgfSxcbiAgICAgICAgICBkZWZpbmVQcm9wZXJ0eShwcm94eVRhcmdldCwgcHJvcCwgZGVzYykge1xuICAgICAgICAgICAgcmV0dXJuIFJlZmxlY3QuZGVmaW5lUHJvcGVydHkoY2FjaGUsIHByb3AsIGRlc2MpO1xuICAgICAgICAgIH0sXG4gICAgICAgICAgZGVsZXRlUHJvcGVydHkocHJveHlUYXJnZXQsIHByb3ApIHtcbiAgICAgICAgICAgIHJldHVybiBSZWZsZWN0LmRlbGV0ZVByb3BlcnR5KGNhY2hlLCBwcm9wKTtcbiAgICAgICAgICB9XG4gICAgICAgIH07XG5cbiAgICAgICAgLy8gUGVyIGNvbnRyYWN0IG9mIHRoZSBQcm94eSBBUEksIHRoZSBcImdldFwiIHByb3h5IGhhbmRsZXIgbXVzdCByZXR1cm4gdGhlXG4gICAgICAgIC8vIG9yaWdpbmFsIHZhbHVlIG9mIHRoZSB0YXJnZXQgaWYgdGhhdCB2YWx1ZSBpcyBkZWNsYXJlZCByZWFkLW9ubHkgYW5kXG4gICAgICAgIC8vIG5vbi1jb25maWd1cmFibGUuIEZvciB0aGlzIHJlYXNvbiwgd2UgY3JlYXRlIGFuIG9iamVjdCB3aXRoIHRoZVxuICAgICAgICAvLyBwcm90b3R5cGUgc2V0IHRvIGB0YXJnZXRgIGluc3RlYWQgb2YgdXNpbmcgYHRhcmdldGAgZGlyZWN0bHkuXG4gICAgICAgIC8vIE90aGVyd2lzZSB3ZSBjYW5ub3QgcmV0dXJuIGEgY3VzdG9tIG9iamVjdCBmb3IgQVBJcyB0aGF0XG4gICAgICAgIC8vIGFyZSBkZWNsYXJlZCByZWFkLW9ubHkgYW5kIG5vbi1jb25maWd1cmFibGUsIHN1Y2ggYXMgYGNocm9tZS5kZXZ0b29sc2AuXG4gICAgICAgIC8vXG4gICAgICAgIC8vIFRoZSBwcm94eSBoYW5kbGVycyB0aGVtc2VsdmVzIHdpbGwgc3RpbGwgdXNlIHRoZSBvcmlnaW5hbCBgdGFyZ2V0YFxuICAgICAgICAvLyBpbnN0ZWFkIG9mIHRoZSBgcHJveHlUYXJnZXRgLCBzbyB0aGF0IHRoZSBtZXRob2RzIGFuZCBwcm9wZXJ0aWVzIGFyZVxuICAgICAgICAvLyBkZXJlZmVyZW5jZWQgdmlhIHRoZSBvcmlnaW5hbCB0YXJnZXRzLlxuICAgICAgICBsZXQgcHJveHlUYXJnZXQgPSBPYmplY3QuY3JlYXRlKHRhcmdldCk7XG4gICAgICAgIHJldHVybiBuZXcgUHJveHkocHJveHlUYXJnZXQsIGhhbmRsZXJzKTtcbiAgICAgIH07XG5cbiAgICAgIC8qKlxuICAgICAgICogQ3JlYXRlcyBhIHNldCBvZiB3cmFwcGVyIGZ1bmN0aW9ucyBmb3IgYW4gZXZlbnQgb2JqZWN0LCB3aGljaCBoYW5kbGVzXG4gICAgICAgKiB3cmFwcGluZyBvZiBsaXN0ZW5lciBmdW5jdGlvbnMgdGhhdCB0aG9zZSBtZXNzYWdlcyBhcmUgcGFzc2VkLlxuICAgICAgICpcbiAgICAgICAqIEEgc2luZ2xlIHdyYXBwZXIgaXMgY3JlYXRlZCBmb3IgZWFjaCBsaXN0ZW5lciBmdW5jdGlvbiwgYW5kIHN0b3JlZCBpbiBhXG4gICAgICAgKiBtYXAuIFN1YnNlcXVlbnQgY2FsbHMgdG8gYGFkZExpc3RlbmVyYCwgYGhhc0xpc3RlbmVyYCwgb3IgYHJlbW92ZUxpc3RlbmVyYFxuICAgICAgICogcmV0cmlldmUgdGhlIG9yaWdpbmFsIHdyYXBwZXIsIHNvIHRoYXQgIGF0dGVtcHRzIHRvIHJlbW92ZSBhXG4gICAgICAgKiBwcmV2aW91c2x5LWFkZGVkIGxpc3RlbmVyIHdvcmsgYXMgZXhwZWN0ZWQuXG4gICAgICAgKlxuICAgICAgICogQHBhcmFtIHtEZWZhdWx0V2Vha01hcDxmdW5jdGlvbiwgZnVuY3Rpb24+fSB3cmFwcGVyTWFwXG4gICAgICAgKiAgICAgICAgQSBEZWZhdWx0V2Vha01hcCBvYmplY3Qgd2hpY2ggd2lsbCBjcmVhdGUgdGhlIGFwcHJvcHJpYXRlIHdyYXBwZXJcbiAgICAgICAqICAgICAgICBmb3IgYSBnaXZlbiBsaXN0ZW5lciBmdW5jdGlvbiB3aGVuIG9uZSBkb2VzIG5vdCBleGlzdCwgYW5kIHJldHJpZXZlXG4gICAgICAgKiAgICAgICAgYW4gZXhpc3Rpbmcgb25lIHdoZW4gaXQgZG9lcy5cbiAgICAgICAqXG4gICAgICAgKiBAcmV0dXJucyB7b2JqZWN0fVxuICAgICAgICovXG4gICAgICBjb25zdCB3cmFwRXZlbnQgPSB3cmFwcGVyTWFwID0+ICh7XG4gICAgICAgIGFkZExpc3RlbmVyKHRhcmdldCwgbGlzdGVuZXIsIC4uLmFyZ3MpIHtcbiAgICAgICAgICB0YXJnZXQuYWRkTGlzdGVuZXIod3JhcHBlck1hcC5nZXQobGlzdGVuZXIpLCAuLi5hcmdzKTtcbiAgICAgICAgfSxcbiAgICAgICAgaGFzTGlzdGVuZXIodGFyZ2V0LCBsaXN0ZW5lcikge1xuICAgICAgICAgIHJldHVybiB0YXJnZXQuaGFzTGlzdGVuZXIod3JhcHBlck1hcC5nZXQobGlzdGVuZXIpKTtcbiAgICAgICAgfSxcbiAgICAgICAgcmVtb3ZlTGlzdGVuZXIodGFyZ2V0LCBsaXN0ZW5lcikge1xuICAgICAgICAgIHRhcmdldC5yZW1vdmVMaXN0ZW5lcih3cmFwcGVyTWFwLmdldChsaXN0ZW5lcikpO1xuICAgICAgICB9XG4gICAgICB9KTtcbiAgICAgIGNvbnN0IG9uUmVxdWVzdEZpbmlzaGVkV3JhcHBlcnMgPSBuZXcgRGVmYXVsdFdlYWtNYXAobGlzdGVuZXIgPT4ge1xuICAgICAgICBpZiAodHlwZW9mIGxpc3RlbmVyICE9PSBcImZ1bmN0aW9uXCIpIHtcbiAgICAgICAgICByZXR1cm4gbGlzdGVuZXI7XG4gICAgICAgIH1cblxuICAgICAgICAvKipcbiAgICAgICAgICogV3JhcHMgYW4gb25SZXF1ZXN0RmluaXNoZWQgbGlzdGVuZXIgZnVuY3Rpb24gc28gdGhhdCBpdCB3aWxsIHJldHVybiBhXG4gICAgICAgICAqIGBnZXRDb250ZW50KClgIHByb3BlcnR5IHdoaWNoIHJldHVybnMgYSBgUHJvbWlzZWAgcmF0aGVyIHRoYW4gdXNpbmcgYVxuICAgICAgICAgKiBjYWxsYmFjayBBUEkuXG4gICAgICAgICAqXG4gICAgICAgICAqIEBwYXJhbSB7b2JqZWN0fSByZXFcbiAgICAgICAgICogICAgICAgIFRoZSBIQVIgZW50cnkgb2JqZWN0IHJlcHJlc2VudGluZyB0aGUgbmV0d29yayByZXF1ZXN0LlxuICAgICAgICAgKi9cbiAgICAgICAgcmV0dXJuIGZ1bmN0aW9uIG9uUmVxdWVzdEZpbmlzaGVkKHJlcSkge1xuICAgICAgICAgIGNvbnN0IHdyYXBwZWRSZXEgPSB3cmFwT2JqZWN0KHJlcSwge30gLyogd3JhcHBlcnMgKi8sIHtcbiAgICAgICAgICAgIGdldENvbnRlbnQ6IHtcbiAgICAgICAgICAgICAgbWluQXJnczogMCxcbiAgICAgICAgICAgICAgbWF4QXJnczogMFxuICAgICAgICAgICAgfVxuICAgICAgICAgIH0pO1xuICAgICAgICAgIGxpc3RlbmVyKHdyYXBwZWRSZXEpO1xuICAgICAgICB9O1xuICAgICAgfSk7XG4gICAgICBjb25zdCBvbk1lc3NhZ2VXcmFwcGVycyA9IG5ldyBEZWZhdWx0V2Vha01hcChsaXN0ZW5lciA9PiB7XG4gICAgICAgIGlmICh0eXBlb2YgbGlzdGVuZXIgIT09IFwiZnVuY3Rpb25cIikge1xuICAgICAgICAgIHJldHVybiBsaXN0ZW5lcjtcbiAgICAgICAgfVxuXG4gICAgICAgIC8qKlxuICAgICAgICAgKiBXcmFwcyBhIG1lc3NhZ2UgbGlzdGVuZXIgZnVuY3Rpb24gc28gdGhhdCBpdCBtYXkgc2VuZCByZXNwb25zZXMgYmFzZWQgb25cbiAgICAgICAgICogaXRzIHJldHVybiB2YWx1ZSwgcmF0aGVyIHRoYW4gYnkgcmV0dXJuaW5nIGEgc2VudGluZWwgdmFsdWUgYW5kIGNhbGxpbmcgYVxuICAgICAgICAgKiBjYWxsYmFjay4gSWYgdGhlIGxpc3RlbmVyIGZ1bmN0aW9uIHJldHVybnMgYSBQcm9taXNlLCB0aGUgcmVzcG9uc2UgaXNcbiAgICAgICAgICogc2VudCB3aGVuIHRoZSBwcm9taXNlIGVpdGhlciByZXNvbHZlcyBvciByZWplY3RzLlxuICAgICAgICAgKlxuICAgICAgICAgKiBAcGFyYW0geyp9IG1lc3NhZ2VcbiAgICAgICAgICogICAgICAgIFRoZSBtZXNzYWdlIHNlbnQgYnkgdGhlIG90aGVyIGVuZCBvZiB0aGUgY2hhbm5lbC5cbiAgICAgICAgICogQHBhcmFtIHtvYmplY3R9IHNlbmRlclxuICAgICAgICAgKiAgICAgICAgRGV0YWlscyBhYm91dCB0aGUgc2VuZGVyIG9mIHRoZSBtZXNzYWdlLlxuICAgICAgICAgKiBAcGFyYW0ge2Z1bmN0aW9uKCopfSBzZW5kUmVzcG9uc2VcbiAgICAgICAgICogICAgICAgIEEgY2FsbGJhY2sgd2hpY2gsIHdoZW4gY2FsbGVkIHdpdGggYW4gYXJiaXRyYXJ5IGFyZ3VtZW50LCBzZW5kc1xuICAgICAgICAgKiAgICAgICAgdGhhdCB2YWx1ZSBhcyBhIHJlc3BvbnNlLlxuICAgICAgICAgKiBAcmV0dXJucyB7Ym9vbGVhbn1cbiAgICAgICAgICogICAgICAgIFRydWUgaWYgdGhlIHdyYXBwZWQgbGlzdGVuZXIgcmV0dXJuZWQgYSBQcm9taXNlLCB3aGljaCB3aWxsIGxhdGVyXG4gICAgICAgICAqICAgICAgICB5aWVsZCBhIHJlc3BvbnNlLiBGYWxzZSBvdGhlcndpc2UuXG4gICAgICAgICAqL1xuICAgICAgICByZXR1cm4gZnVuY3Rpb24gb25NZXNzYWdlKG1lc3NhZ2UsIHNlbmRlciwgc2VuZFJlc3BvbnNlKSB7XG4gICAgICAgICAgbGV0IGRpZENhbGxTZW5kUmVzcG9uc2UgPSBmYWxzZTtcbiAgICAgICAgICBsZXQgd3JhcHBlZFNlbmRSZXNwb25zZTtcbiAgICAgICAgICBsZXQgc2VuZFJlc3BvbnNlUHJvbWlzZSA9IG5ldyBQcm9taXNlKHJlc29sdmUgPT4ge1xuICAgICAgICAgICAgd3JhcHBlZFNlbmRSZXNwb25zZSA9IGZ1bmN0aW9uIChyZXNwb25zZSkge1xuICAgICAgICAgICAgICBkaWRDYWxsU2VuZFJlc3BvbnNlID0gdHJ1ZTtcbiAgICAgICAgICAgICAgcmVzb2x2ZShyZXNwb25zZSk7XG4gICAgICAgICAgICB9O1xuICAgICAgICAgIH0pO1xuICAgICAgICAgIGxldCByZXN1bHQ7XG4gICAgICAgICAgdHJ5IHtcbiAgICAgICAgICAgIHJlc3VsdCA9IGxpc3RlbmVyKG1lc3NhZ2UsIHNlbmRlciwgd3JhcHBlZFNlbmRSZXNwb25zZSk7XG4gICAgICAgICAgfSBjYXRjaCAoZXJyKSB7XG4gICAgICAgICAgICByZXN1bHQgPSBQcm9taXNlLnJlamVjdChlcnIpO1xuICAgICAgICAgIH1cbiAgICAgICAgICBjb25zdCBpc1Jlc3VsdFRoZW5hYmxlID0gcmVzdWx0ICE9PSB0cnVlICYmIGlzVGhlbmFibGUocmVzdWx0KTtcblxuICAgICAgICAgIC8vIElmIHRoZSBsaXN0ZW5lciBkaWRuJ3QgcmV0dXJuZWQgdHJ1ZSBvciBhIFByb21pc2UsIG9yIGNhbGxlZFxuICAgICAgICAgIC8vIHdyYXBwZWRTZW5kUmVzcG9uc2Ugc3luY2hyb25vdXNseSwgd2UgY2FuIGV4aXQgZWFybGllclxuICAgICAgICAgIC8vIGJlY2F1c2UgdGhlcmUgd2lsbCBiZSBubyByZXNwb25zZSBzZW50IGZyb20gdGhpcyBsaXN0ZW5lci5cbiAgICAgICAgICBpZiAocmVzdWx0ICE9PSB0cnVlICYmICFpc1Jlc3VsdFRoZW5hYmxlICYmICFkaWRDYWxsU2VuZFJlc3BvbnNlKSB7XG4gICAgICAgICAgICByZXR1cm4gZmFsc2U7XG4gICAgICAgICAgfVxuXG4gICAgICAgICAgLy8gQSBzbWFsbCBoZWxwZXIgdG8gc2VuZCB0aGUgbWVzc2FnZSBpZiB0aGUgcHJvbWlzZSByZXNvbHZlc1xuICAgICAgICAgIC8vIGFuZCBhbiBlcnJvciBpZiB0aGUgcHJvbWlzZSByZWplY3RzIChhIHdyYXBwZWQgc2VuZE1lc3NhZ2UgaGFzXG4gICAgICAgICAgLy8gdG8gdHJhbnNsYXRlIHRoZSBtZXNzYWdlIGludG8gYSByZXNvbHZlZCBwcm9taXNlIG9yIGEgcmVqZWN0ZWRcbiAgICAgICAgICAvLyBwcm9taXNlKS5cbiAgICAgICAgICBjb25zdCBzZW5kUHJvbWlzZWRSZXN1bHQgPSBwcm9taXNlID0+IHtcbiAgICAgICAgICAgIHByb21pc2UudGhlbihtc2cgPT4ge1xuICAgICAgICAgICAgICAvLyBzZW5kIHRoZSBtZXNzYWdlIHZhbHVlLlxuICAgICAgICAgICAgICBzZW5kUmVzcG9uc2UobXNnKTtcbiAgICAgICAgICAgIH0sIGVycm9yID0+IHtcbiAgICAgICAgICAgICAgLy8gU2VuZCBhIEpTT04gcmVwcmVzZW50YXRpb24gb2YgdGhlIGVycm9yIGlmIHRoZSByZWplY3RlZCB2YWx1ZVxuICAgICAgICAgICAgICAvLyBpcyBhbiBpbnN0YW5jZSBvZiBlcnJvciwgb3IgdGhlIG9iamVjdCBpdHNlbGYgb3RoZXJ3aXNlLlxuICAgICAgICAgICAgICBsZXQgbWVzc2FnZTtcbiAgICAgICAgICAgICAgaWYgKGVycm9yICYmIChlcnJvciBpbnN0YW5jZW9mIEVycm9yIHx8IHR5cGVvZiBlcnJvci5tZXNzYWdlID09PSBcInN0cmluZ1wiKSkge1xuICAgICAgICAgICAgICAgIG1lc3NhZ2UgPSBlcnJvci5tZXNzYWdlO1xuICAgICAgICAgICAgICB9IGVsc2Uge1xuICAgICAgICAgICAgICAgIG1lc3NhZ2UgPSBcIkFuIHVuZXhwZWN0ZWQgZXJyb3Igb2NjdXJyZWRcIjtcbiAgICAgICAgICAgICAgfVxuICAgICAgICAgICAgICBzZW5kUmVzcG9uc2Uoe1xuICAgICAgICAgICAgICAgIF9fbW96V2ViRXh0ZW5zaW9uUG9seWZpbGxSZWplY3RfXzogdHJ1ZSxcbiAgICAgICAgICAgICAgICBtZXNzYWdlXG4gICAgICAgICAgICAgIH0pO1xuICAgICAgICAgICAgfSkuY2F0Y2goZXJyID0+IHtcbiAgICAgICAgICAgICAgLy8gUHJpbnQgYW4gZXJyb3Igb24gdGhlIGNvbnNvbGUgaWYgdW5hYmxlIHRvIHNlbmQgdGhlIHJlc3BvbnNlLlxuICAgICAgICAgICAgICBjb25zb2xlLmVycm9yKFwiRmFpbGVkIHRvIHNlbmQgb25NZXNzYWdlIHJlamVjdGVkIHJlcGx5XCIsIGVycik7XG4gICAgICAgICAgICB9KTtcbiAgICAgICAgICB9O1xuXG4gICAgICAgICAgLy8gSWYgdGhlIGxpc3RlbmVyIHJldHVybmVkIGEgUHJvbWlzZSwgc2VuZCB0aGUgcmVzb2x2ZWQgdmFsdWUgYXMgYVxuICAgICAgICAgIC8vIHJlc3VsdCwgb3RoZXJ3aXNlIHdhaXQgdGhlIHByb21pc2UgcmVsYXRlZCB0byB0aGUgd3JhcHBlZFNlbmRSZXNwb25zZVxuICAgICAgICAgIC8vIGNhbGxiYWNrIHRvIHJlc29sdmUgYW5kIHNlbmQgaXQgYXMgYSByZXNwb25zZS5cbiAgICAgICAgICBpZiAoaXNSZXN1bHRUaGVuYWJsZSkge1xuICAgICAgICAgICAgc2VuZFByb21pc2VkUmVzdWx0KHJlc3VsdCk7XG4gICAgICAgICAgfSBlbHNlIHtcbiAgICAgICAgICAgIHNlbmRQcm9taXNlZFJlc3VsdChzZW5kUmVzcG9uc2VQcm9taXNlKTtcbiAgICAgICAgICB9XG5cbiAgICAgICAgICAvLyBMZXQgQ2hyb21lIGtub3cgdGhhdCB0aGUgbGlzdGVuZXIgaXMgcmVwbHlpbmcuXG4gICAgICAgICAgcmV0dXJuIHRydWU7XG4gICAgICAgIH07XG4gICAgICB9KTtcbiAgICAgIGNvbnN0IHdyYXBwZWRTZW5kTWVzc2FnZUNhbGxiYWNrID0gKHtcbiAgICAgICAgcmVqZWN0LFxuICAgICAgICByZXNvbHZlXG4gICAgICB9LCByZXBseSkgPT4ge1xuICAgICAgICBpZiAoZXh0ZW5zaW9uQVBJcy5ydW50aW1lLmxhc3RFcnJvcikge1xuICAgICAgICAgIC8vIERldGVjdCB3aGVuIG5vbmUgb2YgdGhlIGxpc3RlbmVycyByZXBsaWVkIHRvIHRoZSBzZW5kTWVzc2FnZSBjYWxsIGFuZCByZXNvbHZlXG4gICAgICAgICAgLy8gdGhlIHByb21pc2UgdG8gdW5kZWZpbmVkIGFzIGluIEZpcmVmb3guXG4gICAgICAgICAgLy8gU2VlIGh0dHBzOi8vZ2l0aHViLmNvbS9tb3ppbGxhL3dlYmV4dGVuc2lvbi1wb2x5ZmlsbC9pc3N1ZXMvMTMwXG4gICAgICAgICAgaWYgKGV4dGVuc2lvbkFQSXMucnVudGltZS5sYXN0RXJyb3IubWVzc2FnZSA9PT0gQ0hST01FX1NFTkRfTUVTU0FHRV9DQUxMQkFDS19OT19SRVNQT05TRV9NRVNTQUdFKSB7XG4gICAgICAgICAgICByZXNvbHZlKCk7XG4gICAgICAgICAgfSBlbHNlIHtcbiAgICAgICAgICAgIHJlamVjdChuZXcgRXJyb3IoZXh0ZW5zaW9uQVBJcy5ydW50aW1lLmxhc3RFcnJvci5tZXNzYWdlKSk7XG4gICAgICAgICAgfVxuICAgICAgICB9IGVsc2UgaWYgKHJlcGx5ICYmIHJlcGx5Ll9fbW96V2ViRXh0ZW5zaW9uUG9seWZpbGxSZWplY3RfXykge1xuICAgICAgICAgIC8vIENvbnZlcnQgYmFjayB0aGUgSlNPTiByZXByZXNlbnRhdGlvbiBvZiB0aGUgZXJyb3IgaW50b1xuICAgICAgICAgIC8vIGFuIEVycm9yIGluc3RhbmNlLlxuICAgICAgICAgIHJlamVjdChuZXcgRXJyb3IocmVwbHkubWVzc2FnZSkpO1xuICAgICAgICB9IGVsc2Uge1xuICAgICAgICAgIHJlc29sdmUocmVwbHkpO1xuICAgICAgICB9XG4gICAgICB9O1xuICAgICAgY29uc3Qgd3JhcHBlZFNlbmRNZXNzYWdlID0gKG5hbWUsIG1ldGFkYXRhLCBhcGlOYW1lc3BhY2VPYmosIC4uLmFyZ3MpID0+IHtcbiAgICAgICAgaWYgKGFyZ3MubGVuZ3RoIDwgbWV0YWRhdGEubWluQXJncykge1xuICAgICAgICAgIHRocm93IG5ldyBFcnJvcihgRXhwZWN0ZWQgYXQgbGVhc3QgJHttZXRhZGF0YS5taW5BcmdzfSAke3BsdXJhbGl6ZUFyZ3VtZW50cyhtZXRhZGF0YS5taW5BcmdzKX0gZm9yICR7bmFtZX0oKSwgZ290ICR7YXJncy5sZW5ndGh9YCk7XG4gICAgICAgIH1cbiAgICAgICAgaWYgKGFyZ3MubGVuZ3RoID4gbWV0YWRhdGEubWF4QXJncykge1xuICAgICAgICAgIHRocm93IG5ldyBFcnJvcihgRXhwZWN0ZWQgYXQgbW9zdCAke21ldGFkYXRhLm1heEFyZ3N9ICR7cGx1cmFsaXplQXJndW1lbnRzKG1ldGFkYXRhLm1heEFyZ3MpfSBmb3IgJHtuYW1lfSgpLCBnb3QgJHthcmdzLmxlbmd0aH1gKTtcbiAgICAgICAgfVxuICAgICAgICByZXR1cm4gbmV3IFByb21pc2UoKHJlc29sdmUsIHJlamVjdCkgPT4ge1xuICAgICAgICAgIGNvbnN0IHdyYXBwZWRDYiA9IHdyYXBwZWRTZW5kTWVzc2FnZUNhbGxiYWNrLmJpbmQobnVsbCwge1xuICAgICAgICAgICAgcmVzb2x2ZSxcbiAgICAgICAgICAgIHJlamVjdFxuICAgICAgICAgIH0pO1xuICAgICAgICAgIGFyZ3MucHVzaCh3cmFwcGVkQ2IpO1xuICAgICAgICAgIGFwaU5hbWVzcGFjZU9iai5zZW5kTWVzc2FnZSguLi5hcmdzKTtcbiAgICAgICAgfSk7XG4gICAgICB9O1xuICAgICAgY29uc3Qgc3RhdGljV3JhcHBlcnMgPSB7XG4gICAgICAgIGRldnRvb2xzOiB7XG4gICAgICAgICAgbmV0d29yazoge1xuICAgICAgICAgICAgb25SZXF1ZXN0RmluaXNoZWQ6IHdyYXBFdmVudChvblJlcXVlc3RGaW5pc2hlZFdyYXBwZXJzKVxuICAgICAgICAgIH1cbiAgICAgICAgfSxcbiAgICAgICAgcnVudGltZToge1xuICAgICAgICAgIG9uTWVzc2FnZTogd3JhcEV2ZW50KG9uTWVzc2FnZVdyYXBwZXJzKSxcbiAgICAgICAgICBvbk1lc3NhZ2VFeHRlcm5hbDogd3JhcEV2ZW50KG9uTWVzc2FnZVdyYXBwZXJzKSxcbiAgICAgICAgICBzZW5kTWVzc2FnZTogd3JhcHBlZFNlbmRNZXNzYWdlLmJpbmQobnVsbCwgXCJzZW5kTWVzc2FnZVwiLCB7XG4gICAgICAgICAgICBtaW5BcmdzOiAxLFxuICAgICAgICAgICAgbWF4QXJnczogM1xuICAgICAgICAgIH0pXG4gICAgICAgIH0sXG4gICAgICAgIHRhYnM6IHtcbiAgICAgICAgICBzZW5kTWVzc2FnZTogd3JhcHBlZFNlbmRNZXNzYWdlLmJpbmQobnVsbCwgXCJzZW5kTWVzc2FnZVwiLCB7XG4gICAgICAgICAgICBtaW5BcmdzOiAyLFxuICAgICAgICAgICAgbWF4QXJnczogM1xuICAgICAgICAgIH0pXG4gICAgICAgIH1cbiAgICAgIH07XG4gICAgICBjb25zdCBzZXR0aW5nTWV0YWRhdGEgPSB7XG4gICAgICAgIGNsZWFyOiB7XG4gICAgICAgICAgbWluQXJnczogMSxcbiAgICAgICAgICBtYXhBcmdzOiAxXG4gICAgICAgIH0sXG4gICAgICAgIGdldDoge1xuICAgICAgICAgIG1pbkFyZ3M6IDEsXG4gICAgICAgICAgbWF4QXJnczogMVxuICAgICAgICB9LFxuICAgICAgICBzZXQ6IHtcbiAgICAgICAgICBtaW5BcmdzOiAxLFxuICAgICAgICAgIG1heEFyZ3M6IDFcbiAgICAgICAgfVxuICAgICAgfTtcbiAgICAgIGFwaU1ldGFkYXRhLnByaXZhY3kgPSB7XG4gICAgICAgIG5ldHdvcms6IHtcbiAgICAgICAgICBcIipcIjogc2V0dGluZ01ldGFkYXRhXG4gICAgICAgIH0sXG4gICAgICAgIHNlcnZpY2VzOiB7XG4gICAgICAgICAgXCIqXCI6IHNldHRpbmdNZXRhZGF0YVxuICAgICAgICB9LFxuICAgICAgICB3ZWJzaXRlczoge1xuICAgICAgICAgIFwiKlwiOiBzZXR0aW5nTWV0YWRhdGFcbiAgICAgICAgfVxuICAgICAgfTtcbiAgICAgIHJldHVybiB3cmFwT2JqZWN0KGV4dGVuc2lvbkFQSXMsIHN0YXRpY1dyYXBwZXJzLCBhcGlNZXRhZGF0YSk7XG4gICAgfTtcblxuICAgIC8vIFRoZSBidWlsZCBwcm9jZXNzIGFkZHMgYSBVTUQgd3JhcHBlciBhcm91bmQgdGhpcyBmaWxlLCB3aGljaCBtYWtlcyB0aGVcbiAgICAvLyBgbW9kdWxlYCB2YXJpYWJsZSBhdmFpbGFibGUuXG4gICAgbW9kdWxlLmV4cG9ydHMgPSB3cmFwQVBJcyhjaHJvbWUpO1xuICB9IGVsc2Uge1xuICAgIG1vZHVsZS5leHBvcnRzID0gZ2xvYmFsVGhpcy5icm93c2VyO1xuICB9XG59KTtcbi8vIyBzb3VyY2VNYXBwaW5nVVJMPWJyb3dzZXItcG9seWZpbGwuanMubWFwXG4iLCJpbXBvcnQgb3JpZ2luYWxCcm93c2VyIGZyb20gXCJ3ZWJleHRlbnNpb24tcG9seWZpbGxcIjtcbmV4cG9ydCBjb25zdCBicm93c2VyID0gb3JpZ2luYWxCcm93c2VyO1xuIiwiZnVuY3Rpb24gcHJpbnQobWV0aG9kLCAuLi5hcmdzKSB7XG4gIGlmIChpbXBvcnQubWV0YS5lbnYuTU9ERSA9PT0gXCJwcm9kdWN0aW9uXCIpIHJldHVybjtcbiAgaWYgKHR5cGVvZiBhcmdzWzBdID09PSBcInN0cmluZ1wiKSB7XG4gICAgY29uc3QgbWVzc2FnZSA9IGFyZ3Muc2hpZnQoKTtcbiAgICBtZXRob2QoYFt3eHRdICR7bWVzc2FnZX1gLCAuLi5hcmdzKTtcbiAgfSBlbHNlIHtcbiAgICBtZXRob2QoXCJbd3h0XVwiLCAuLi5hcmdzKTtcbiAgfVxufVxuZXhwb3J0IGNvbnN0IGxvZ2dlciA9IHtcbiAgZGVidWc6ICguLi5hcmdzKSA9PiBwcmludChjb25zb2xlLmRlYnVnLCAuLi5hcmdzKSxcbiAgbG9nOiAoLi4uYXJncykgPT4gcHJpbnQoY29uc29sZS5sb2csIC4uLmFyZ3MpLFxuICB3YXJuOiAoLi4uYXJncykgPT4gcHJpbnQoY29uc29sZS53YXJuLCAuLi5hcmdzKSxcbiAgZXJyb3I6ICguLi5hcmdzKSA9PiBwcmludChjb25zb2xlLmVycm9yLCAuLi5hcmdzKVxufTtcbiIsImltcG9ydCB7IGJyb3dzZXIgfSBmcm9tIFwid3h0L2Jyb3dzZXJcIjtcbmV4cG9ydCBjbGFzcyBXeHRMb2NhdGlvbkNoYW5nZUV2ZW50IGV4dGVuZHMgRXZlbnQge1xuICBjb25zdHJ1Y3RvcihuZXdVcmwsIG9sZFVybCkge1xuICAgIHN1cGVyKFd4dExvY2F0aW9uQ2hhbmdlRXZlbnQuRVZFTlRfTkFNRSwge30pO1xuICAgIHRoaXMubmV3VXJsID0gbmV3VXJsO1xuICAgIHRoaXMub2xkVXJsID0gb2xkVXJsO1xuICB9XG4gIHN0YXRpYyBFVkVOVF9OQU1FID0gZ2V0VW5pcXVlRXZlbnROYW1lKFwid3h0OmxvY2F0aW9uY2hhbmdlXCIpO1xufVxuZXhwb3J0IGZ1bmN0aW9uIGdldFVuaXF1ZUV2ZW50TmFtZShldmVudE5hbWUpIHtcbiAgcmV0dXJuIGAke2Jyb3dzZXI/LnJ1bnRpbWU/LmlkfToke2ltcG9ydC5tZXRhLmVudi5FTlRSWVBPSU5UfToke2V2ZW50TmFtZX1gO1xufVxuIiwiaW1wb3J0IHsgV3h0TG9jYXRpb25DaGFuZ2VFdmVudCB9IGZyb20gXCIuL2N1c3RvbS1ldmVudHMubWpzXCI7XG5leHBvcnQgZnVuY3Rpb24gY3JlYXRlTG9jYXRpb25XYXRjaGVyKGN0eCkge1xuICBsZXQgaW50ZXJ2YWw7XG4gIGxldCBvbGRVcmw7XG4gIHJldHVybiB7XG4gICAgLyoqXG4gICAgICogRW5zdXJlIHRoZSBsb2NhdGlvbiB3YXRjaGVyIGlzIGFjdGl2ZWx5IGxvb2tpbmcgZm9yIFVSTCBjaGFuZ2VzLiBJZiBpdCdzIGFscmVhZHkgd2F0Y2hpbmcsXG4gICAgICogdGhpcyBpcyBhIG5vb3AuXG4gICAgICovXG4gICAgcnVuKCkge1xuICAgICAgaWYgKGludGVydmFsICE9IG51bGwpIHJldHVybjtcbiAgICAgIG9sZFVybCA9IG5ldyBVUkwobG9jYXRpb24uaHJlZik7XG4gICAgICBpbnRlcnZhbCA9IGN0eC5zZXRJbnRlcnZhbCgoKSA9PiB7XG4gICAgICAgIGxldCBuZXdVcmwgPSBuZXcgVVJMKGxvY2F0aW9uLmhyZWYpO1xuICAgICAgICBpZiAobmV3VXJsLmhyZWYgIT09IG9sZFVybC5ocmVmKSB7XG4gICAgICAgICAgd2luZG93LmRpc3BhdGNoRXZlbnQobmV3IFd4dExvY2F0aW9uQ2hhbmdlRXZlbnQobmV3VXJsLCBvbGRVcmwpKTtcbiAgICAgICAgICBvbGRVcmwgPSBuZXdVcmw7XG4gICAgICAgIH1cbiAgICAgIH0sIDFlMyk7XG4gICAgfVxuICB9O1xufVxuIiwiaW1wb3J0IHsgYnJvd3NlciB9IGZyb20gXCJ3eHQvYnJvd3NlclwiO1xuaW1wb3J0IHsgbG9nZ2VyIH0gZnJvbSBcIi4uLy4uL3NhbmRib3gvdXRpbHMvbG9nZ2VyLm1qc1wiO1xuaW1wb3J0IHsgZ2V0VW5pcXVlRXZlbnROYW1lIH0gZnJvbSBcIi4vY3VzdG9tLWV2ZW50cy5tanNcIjtcbmltcG9ydCB7IGNyZWF0ZUxvY2F0aW9uV2F0Y2hlciB9IGZyb20gXCIuL2xvY2F0aW9uLXdhdGNoZXIubWpzXCI7XG5leHBvcnQgY2xhc3MgQ29udGVudFNjcmlwdENvbnRleHQge1xuICBjb25zdHJ1Y3Rvcihjb250ZW50U2NyaXB0TmFtZSwgb3B0aW9ucykge1xuICAgIHRoaXMuY29udGVudFNjcmlwdE5hbWUgPSBjb250ZW50U2NyaXB0TmFtZTtcbiAgICB0aGlzLm9wdGlvbnMgPSBvcHRpb25zO1xuICAgIHRoaXMuYWJvcnRDb250cm9sbGVyID0gbmV3IEFib3J0Q29udHJvbGxlcigpO1xuICAgIGlmICh0aGlzLmlzVG9wRnJhbWUpIHtcbiAgICAgIHRoaXMubGlzdGVuRm9yTmV3ZXJTY3JpcHRzKHsgaWdub3JlRmlyc3RFdmVudDogdHJ1ZSB9KTtcbiAgICAgIHRoaXMuc3RvcE9sZFNjcmlwdHMoKTtcbiAgICB9IGVsc2Uge1xuICAgICAgdGhpcy5saXN0ZW5Gb3JOZXdlclNjcmlwdHMoKTtcbiAgICB9XG4gIH1cbiAgc3RhdGljIFNDUklQVF9TVEFSVEVEX01FU1NBR0VfVFlQRSA9IGdldFVuaXF1ZUV2ZW50TmFtZShcbiAgICBcInd4dDpjb250ZW50LXNjcmlwdC1zdGFydGVkXCJcbiAgKTtcbiAgaXNUb3BGcmFtZSA9IHdpbmRvdy5zZWxmID09PSB3aW5kb3cudG9wO1xuICBhYm9ydENvbnRyb2xsZXI7XG4gIGxvY2F0aW9uV2F0Y2hlciA9IGNyZWF0ZUxvY2F0aW9uV2F0Y2hlcih0aGlzKTtcbiAgcmVjZWl2ZWRNZXNzYWdlSWRzID0gLyogQF9fUFVSRV9fICovIG5ldyBTZXQoKTtcbiAgZ2V0IHNpZ25hbCgpIHtcbiAgICByZXR1cm4gdGhpcy5hYm9ydENvbnRyb2xsZXIuc2lnbmFsO1xuICB9XG4gIGFib3J0KHJlYXNvbikge1xuICAgIHJldHVybiB0aGlzLmFib3J0Q29udHJvbGxlci5hYm9ydChyZWFzb24pO1xuICB9XG4gIGdldCBpc0ludmFsaWQoKSB7XG4gICAgaWYgKGJyb3dzZXIucnVudGltZS5pZCA9PSBudWxsKSB7XG4gICAgICB0aGlzLm5vdGlmeUludmFsaWRhdGVkKCk7XG4gICAgfVxuICAgIHJldHVybiB0aGlzLnNpZ25hbC5hYm9ydGVkO1xuICB9XG4gIGdldCBpc1ZhbGlkKCkge1xuICAgIHJldHVybiAhdGhpcy5pc0ludmFsaWQ7XG4gIH1cbiAgLyoqXG4gICAqIEFkZCBhIGxpc3RlbmVyIHRoYXQgaXMgY2FsbGVkIHdoZW4gdGhlIGNvbnRlbnQgc2NyaXB0J3MgY29udGV4dCBpcyBpbnZhbGlkYXRlZC5cbiAgICpcbiAgICogQHJldHVybnMgQSBmdW5jdGlvbiB0byByZW1vdmUgdGhlIGxpc3RlbmVyLlxuICAgKlxuICAgKiBAZXhhbXBsZVxuICAgKiBicm93c2VyLnJ1bnRpbWUub25NZXNzYWdlLmFkZExpc3RlbmVyKGNiKTtcbiAgICogY29uc3QgcmVtb3ZlSW52YWxpZGF0ZWRMaXN0ZW5lciA9IGN0eC5vbkludmFsaWRhdGVkKCgpID0+IHtcbiAgICogICBicm93c2VyLnJ1bnRpbWUub25NZXNzYWdlLnJlbW92ZUxpc3RlbmVyKGNiKTtcbiAgICogfSlcbiAgICogLy8gLi4uXG4gICAqIHJlbW92ZUludmFsaWRhdGVkTGlzdGVuZXIoKTtcbiAgICovXG4gIG9uSW52YWxpZGF0ZWQoY2IpIHtcbiAgICB0aGlzLnNpZ25hbC5hZGRFdmVudExpc3RlbmVyKFwiYWJvcnRcIiwgY2IpO1xuICAgIHJldHVybiAoKSA9PiB0aGlzLnNpZ25hbC5yZW1vdmVFdmVudExpc3RlbmVyKFwiYWJvcnRcIiwgY2IpO1xuICB9XG4gIC8qKlxuICAgKiBSZXR1cm4gYSBwcm9taXNlIHRoYXQgbmV2ZXIgcmVzb2x2ZXMuIFVzZWZ1bCBpZiB5b3UgaGF2ZSBhbiBhc3luYyBmdW5jdGlvbiB0aGF0IHNob3VsZG4ndCBydW5cbiAgICogYWZ0ZXIgdGhlIGNvbnRleHQgaXMgZXhwaXJlZC5cbiAgICpcbiAgICogQGV4YW1wbGVcbiAgICogY29uc3QgZ2V0VmFsdWVGcm9tU3RvcmFnZSA9IGFzeW5jICgpID0+IHtcbiAgICogICBpZiAoY3R4LmlzSW52YWxpZCkgcmV0dXJuIGN0eC5ibG9jaygpO1xuICAgKlxuICAgKiAgIC8vIC4uLlxuICAgKiB9XG4gICAqL1xuICBibG9jaygpIHtcbiAgICByZXR1cm4gbmV3IFByb21pc2UoKCkgPT4ge1xuICAgIH0pO1xuICB9XG4gIC8qKlxuICAgKiBXcmFwcGVyIGFyb3VuZCBgd2luZG93LnNldEludGVydmFsYCB0aGF0IGF1dG9tYXRpY2FsbHkgY2xlYXJzIHRoZSBpbnRlcnZhbCB3aGVuIGludmFsaWRhdGVkLlxuICAgKi9cbiAgc2V0SW50ZXJ2YWwoaGFuZGxlciwgdGltZW91dCkge1xuICAgIGNvbnN0IGlkID0gc2V0SW50ZXJ2YWwoKCkgPT4ge1xuICAgICAgaWYgKHRoaXMuaXNWYWxpZCkgaGFuZGxlcigpO1xuICAgIH0sIHRpbWVvdXQpO1xuICAgIHRoaXMub25JbnZhbGlkYXRlZCgoKSA9PiBjbGVhckludGVydmFsKGlkKSk7XG4gICAgcmV0dXJuIGlkO1xuICB9XG4gIC8qKlxuICAgKiBXcmFwcGVyIGFyb3VuZCBgd2luZG93LnNldFRpbWVvdXRgIHRoYXQgYXV0b21hdGljYWxseSBjbGVhcnMgdGhlIGludGVydmFsIHdoZW4gaW52YWxpZGF0ZWQuXG4gICAqL1xuICBzZXRUaW1lb3V0KGhhbmRsZXIsIHRpbWVvdXQpIHtcbiAgICBjb25zdCBpZCA9IHNldFRpbWVvdXQoKCkgPT4ge1xuICAgICAgaWYgKHRoaXMuaXNWYWxpZCkgaGFuZGxlcigpO1xuICAgIH0sIHRpbWVvdXQpO1xuICAgIHRoaXMub25JbnZhbGlkYXRlZCgoKSA9PiBjbGVhclRpbWVvdXQoaWQpKTtcbiAgICByZXR1cm4gaWQ7XG4gIH1cbiAgLyoqXG4gICAqIFdyYXBwZXIgYXJvdW5kIGB3aW5kb3cucmVxdWVzdEFuaW1hdGlvbkZyYW1lYCB0aGF0IGF1dG9tYXRpY2FsbHkgY2FuY2VscyB0aGUgcmVxdWVzdCB3aGVuXG4gICAqIGludmFsaWRhdGVkLlxuICAgKi9cbiAgcmVxdWVzdEFuaW1hdGlvbkZyYW1lKGNhbGxiYWNrKSB7XG4gICAgY29uc3QgaWQgPSByZXF1ZXN0QW5pbWF0aW9uRnJhbWUoKC4uLmFyZ3MpID0+IHtcbiAgICAgIGlmICh0aGlzLmlzVmFsaWQpIGNhbGxiYWNrKC4uLmFyZ3MpO1xuICAgIH0pO1xuICAgIHRoaXMub25JbnZhbGlkYXRlZCgoKSA9PiBjYW5jZWxBbmltYXRpb25GcmFtZShpZCkpO1xuICAgIHJldHVybiBpZDtcbiAgfVxuICAvKipcbiAgICogV3JhcHBlciBhcm91bmQgYHdpbmRvdy5yZXF1ZXN0SWRsZUNhbGxiYWNrYCB0aGF0IGF1dG9tYXRpY2FsbHkgY2FuY2VscyB0aGUgcmVxdWVzdCB3aGVuXG4gICAqIGludmFsaWRhdGVkLlxuICAgKi9cbiAgcmVxdWVzdElkbGVDYWxsYmFjayhjYWxsYmFjaywgb3B0aW9ucykge1xuICAgIGNvbnN0IGlkID0gcmVxdWVzdElkbGVDYWxsYmFjaygoLi4uYXJncykgPT4ge1xuICAgICAgaWYgKCF0aGlzLnNpZ25hbC5hYm9ydGVkKSBjYWxsYmFjayguLi5hcmdzKTtcbiAgICB9LCBvcHRpb25zKTtcbiAgICB0aGlzLm9uSW52YWxpZGF0ZWQoKCkgPT4gY2FuY2VsSWRsZUNhbGxiYWNrKGlkKSk7XG4gICAgcmV0dXJuIGlkO1xuICB9XG4gIGFkZEV2ZW50TGlzdGVuZXIodGFyZ2V0LCB0eXBlLCBoYW5kbGVyLCBvcHRpb25zKSB7XG4gICAgaWYgKHR5cGUgPT09IFwid3h0OmxvY2F0aW9uY2hhbmdlXCIpIHtcbiAgICAgIGlmICh0aGlzLmlzVmFsaWQpIHRoaXMubG9jYXRpb25XYXRjaGVyLnJ1bigpO1xuICAgIH1cbiAgICB0YXJnZXQuYWRkRXZlbnRMaXN0ZW5lcj8uKFxuICAgICAgdHlwZS5zdGFydHNXaXRoKFwid3h0OlwiKSA/IGdldFVuaXF1ZUV2ZW50TmFtZSh0eXBlKSA6IHR5cGUsXG4gICAgICBoYW5kbGVyLFxuICAgICAge1xuICAgICAgICAuLi5vcHRpb25zLFxuICAgICAgICBzaWduYWw6IHRoaXMuc2lnbmFsXG4gICAgICB9XG4gICAgKTtcbiAgfVxuICAvKipcbiAgICogQGludGVybmFsXG4gICAqIEFib3J0IHRoZSBhYm9ydCBjb250cm9sbGVyIGFuZCBleGVjdXRlIGFsbCBgb25JbnZhbGlkYXRlZGAgbGlzdGVuZXJzLlxuICAgKi9cbiAgbm90aWZ5SW52YWxpZGF0ZWQoKSB7XG4gICAgdGhpcy5hYm9ydChcIkNvbnRlbnQgc2NyaXB0IGNvbnRleHQgaW52YWxpZGF0ZWRcIik7XG4gICAgbG9nZ2VyLmRlYnVnKFxuICAgICAgYENvbnRlbnQgc2NyaXB0IFwiJHt0aGlzLmNvbnRlbnRTY3JpcHROYW1lfVwiIGNvbnRleHQgaW52YWxpZGF0ZWRgXG4gICAgKTtcbiAgfVxuICBzdG9wT2xkU2NyaXB0cygpIHtcbiAgICB3aW5kb3cucG9zdE1lc3NhZ2UoXG4gICAgICB7XG4gICAgICAgIHR5cGU6IENvbnRlbnRTY3JpcHRDb250ZXh0LlNDUklQVF9TVEFSVEVEX01FU1NBR0VfVFlQRSxcbiAgICAgICAgY29udGVudFNjcmlwdE5hbWU6IHRoaXMuY29udGVudFNjcmlwdE5hbWUsXG4gICAgICAgIG1lc3NhZ2VJZDogTWF0aC5yYW5kb20oKS50b1N0cmluZygzNikuc2xpY2UoMilcbiAgICAgIH0sXG4gICAgICBcIipcIlxuICAgICk7XG4gIH1cbiAgdmVyaWZ5U2NyaXB0U3RhcnRlZEV2ZW50KGV2ZW50KSB7XG4gICAgY29uc3QgaXNTY3JpcHRTdGFydGVkRXZlbnQgPSBldmVudC5kYXRhPy50eXBlID09PSBDb250ZW50U2NyaXB0Q29udGV4dC5TQ1JJUFRfU1RBUlRFRF9NRVNTQUdFX1RZUEU7XG4gICAgY29uc3QgaXNTYW1lQ29udGVudFNjcmlwdCA9IGV2ZW50LmRhdGE/LmNvbnRlbnRTY3JpcHROYW1lID09PSB0aGlzLmNvbnRlbnRTY3JpcHROYW1lO1xuICAgIGNvbnN0IGlzTm90RHVwbGljYXRlID0gIXRoaXMucmVjZWl2ZWRNZXNzYWdlSWRzLmhhcyhldmVudC5kYXRhPy5tZXNzYWdlSWQpO1xuICAgIHJldHVybiBpc1NjcmlwdFN0YXJ0ZWRFdmVudCAmJiBpc1NhbWVDb250ZW50U2NyaXB0ICYmIGlzTm90RHVwbGljYXRlO1xuICB9XG4gIGxpc3RlbkZvck5ld2VyU2NyaXB0cyhvcHRpb25zKSB7XG4gICAgbGV0IGlzRmlyc3QgPSB0cnVlO1xuICAgIGNvbnN0IGNiID0gKGV2ZW50KSA9PiB7XG4gICAgICBpZiAodGhpcy52ZXJpZnlTY3JpcHRTdGFydGVkRXZlbnQoZXZlbnQpKSB7XG4gICAgICAgIHRoaXMucmVjZWl2ZWRNZXNzYWdlSWRzLmFkZChldmVudC5kYXRhLm1lc3NhZ2VJZCk7XG4gICAgICAgIGNvbnN0IHdhc0ZpcnN0ID0gaXNGaXJzdDtcbiAgICAgICAgaXNGaXJzdCA9IGZhbHNlO1xuICAgICAgICBpZiAod2FzRmlyc3QgJiYgb3B0aW9ucz8uaWdub3JlRmlyc3RFdmVudCkgcmV0dXJuO1xuICAgICAgICB0aGlzLm5vdGlmeUludmFsaWRhdGVkKCk7XG4gICAgICB9XG4gICAgfTtcbiAgICBhZGRFdmVudExpc3RlbmVyKFwibWVzc2FnZVwiLCBjYik7XG4gICAgdGhpcy5vbkludmFsaWRhdGVkKCgpID0+IHJlbW92ZUV2ZW50TGlzdGVuZXIoXCJtZXNzYWdlXCIsIGNiKSk7XG4gIH1cbn1cbiIsImNvbnN0IG51bGxLZXkgPSBTeW1ib2woJ251bGwnKTsgLy8gYG9iamVjdEhhc2hlc2Aga2V5IGZvciBudWxsXG5cbmxldCBrZXlDb3VudGVyID0gMDtcblxuZXhwb3J0IGRlZmF1bHQgY2xhc3MgTWFueUtleXNNYXAgZXh0ZW5kcyBNYXAge1xuXHRjb25zdHJ1Y3RvcigpIHtcblx0XHRzdXBlcigpO1xuXG5cdFx0dGhpcy5fb2JqZWN0SGFzaGVzID0gbmV3IFdlYWtNYXAoKTtcblx0XHR0aGlzLl9zeW1ib2xIYXNoZXMgPSBuZXcgTWFwKCk7IC8vIGh0dHBzOi8vZ2l0aHViLmNvbS90YzM5L2VjbWEyNjIvaXNzdWVzLzExOTRcblx0XHR0aGlzLl9wdWJsaWNLZXlzID0gbmV3IE1hcCgpO1xuXG5cdFx0Y29uc3QgW3BhaXJzXSA9IGFyZ3VtZW50czsgLy8gTWFwIGNvbXBhdFxuXHRcdGlmIChwYWlycyA9PT0gbnVsbCB8fCBwYWlycyA9PT0gdW5kZWZpbmVkKSB7XG5cdFx0XHRyZXR1cm47XG5cdFx0fVxuXG5cdFx0aWYgKHR5cGVvZiBwYWlyc1tTeW1ib2wuaXRlcmF0b3JdICE9PSAnZnVuY3Rpb24nKSB7XG5cdFx0XHR0aHJvdyBuZXcgVHlwZUVycm9yKHR5cGVvZiBwYWlycyArICcgaXMgbm90IGl0ZXJhYmxlIChjYW5ub3QgcmVhZCBwcm9wZXJ0eSBTeW1ib2woU3ltYm9sLml0ZXJhdG9yKSknKTtcblx0XHR9XG5cblx0XHRmb3IgKGNvbnN0IFtrZXlzLCB2YWx1ZV0gb2YgcGFpcnMpIHtcblx0XHRcdHRoaXMuc2V0KGtleXMsIHZhbHVlKTtcblx0XHR9XG5cdH1cblxuXHRfZ2V0UHVibGljS2V5cyhrZXlzLCBjcmVhdGUgPSBmYWxzZSkge1xuXHRcdGlmICghQXJyYXkuaXNBcnJheShrZXlzKSkge1xuXHRcdFx0dGhyb3cgbmV3IFR5cGVFcnJvcignVGhlIGtleXMgcGFyYW1ldGVyIG11c3QgYmUgYW4gYXJyYXknKTtcblx0XHR9XG5cblx0XHRjb25zdCBwcml2YXRlS2V5ID0gdGhpcy5fZ2V0UHJpdmF0ZUtleShrZXlzLCBjcmVhdGUpO1xuXG5cdFx0bGV0IHB1YmxpY0tleTtcblx0XHRpZiAocHJpdmF0ZUtleSAmJiB0aGlzLl9wdWJsaWNLZXlzLmhhcyhwcml2YXRlS2V5KSkge1xuXHRcdFx0cHVibGljS2V5ID0gdGhpcy5fcHVibGljS2V5cy5nZXQocHJpdmF0ZUtleSk7XG5cdFx0fSBlbHNlIGlmIChjcmVhdGUpIHtcblx0XHRcdHB1YmxpY0tleSA9IFsuLi5rZXlzXTsgLy8gUmVnZW5lcmF0ZSBrZXlzIGFycmF5IHRvIGF2b2lkIGV4dGVybmFsIGludGVyYWN0aW9uXG5cdFx0XHR0aGlzLl9wdWJsaWNLZXlzLnNldChwcml2YXRlS2V5LCBwdWJsaWNLZXkpO1xuXHRcdH1cblxuXHRcdHJldHVybiB7cHJpdmF0ZUtleSwgcHVibGljS2V5fTtcblx0fVxuXG5cdF9nZXRQcml2YXRlS2V5KGtleXMsIGNyZWF0ZSA9IGZhbHNlKSB7XG5cdFx0Y29uc3QgcHJpdmF0ZUtleXMgPSBbXTtcblx0XHRmb3IgKGxldCBrZXkgb2Yga2V5cykge1xuXHRcdFx0aWYgKGtleSA9PT0gbnVsbCkge1xuXHRcdFx0XHRrZXkgPSBudWxsS2V5O1xuXHRcdFx0fVxuXG5cdFx0XHRjb25zdCBoYXNoZXMgPSB0eXBlb2Yga2V5ID09PSAnb2JqZWN0JyB8fCB0eXBlb2Yga2V5ID09PSAnZnVuY3Rpb24nID8gJ19vYmplY3RIYXNoZXMnIDogKHR5cGVvZiBrZXkgPT09ICdzeW1ib2wnID8gJ19zeW1ib2xIYXNoZXMnIDogZmFsc2UpO1xuXG5cdFx0XHRpZiAoIWhhc2hlcykge1xuXHRcdFx0XHRwcml2YXRlS2V5cy5wdXNoKGtleSk7XG5cdFx0XHR9IGVsc2UgaWYgKHRoaXNbaGFzaGVzXS5oYXMoa2V5KSkge1xuXHRcdFx0XHRwcml2YXRlS2V5cy5wdXNoKHRoaXNbaGFzaGVzXS5nZXQoa2V5KSk7XG5cdFx0XHR9IGVsc2UgaWYgKGNyZWF0ZSkge1xuXHRcdFx0XHRjb25zdCBwcml2YXRlS2V5ID0gYEBAbWttLXJlZi0ke2tleUNvdW50ZXIrK31AQGA7XG5cdFx0XHRcdHRoaXNbaGFzaGVzXS5zZXQoa2V5LCBwcml2YXRlS2V5KTtcblx0XHRcdFx0cHJpdmF0ZUtleXMucHVzaChwcml2YXRlS2V5KTtcblx0XHRcdH0gZWxzZSB7XG5cdFx0XHRcdHJldHVybiBmYWxzZTtcblx0XHRcdH1cblx0XHR9XG5cblx0XHRyZXR1cm4gSlNPTi5zdHJpbmdpZnkocHJpdmF0ZUtleXMpO1xuXHR9XG5cblx0c2V0KGtleXMsIHZhbHVlKSB7XG5cdFx0Y29uc3Qge3B1YmxpY0tleX0gPSB0aGlzLl9nZXRQdWJsaWNLZXlzKGtleXMsIHRydWUpO1xuXHRcdHJldHVybiBzdXBlci5zZXQocHVibGljS2V5LCB2YWx1ZSk7XG5cdH1cblxuXHRnZXQoa2V5cykge1xuXHRcdGNvbnN0IHtwdWJsaWNLZXl9ID0gdGhpcy5fZ2V0UHVibGljS2V5cyhrZXlzKTtcblx0XHRyZXR1cm4gc3VwZXIuZ2V0KHB1YmxpY0tleSk7XG5cdH1cblxuXHRoYXMoa2V5cykge1xuXHRcdGNvbnN0IHtwdWJsaWNLZXl9ID0gdGhpcy5fZ2V0UHVibGljS2V5cyhrZXlzKTtcblx0XHRyZXR1cm4gc3VwZXIuaGFzKHB1YmxpY0tleSk7XG5cdH1cblxuXHRkZWxldGUoa2V5cykge1xuXHRcdGNvbnN0IHtwdWJsaWNLZXksIHByaXZhdGVLZXl9ID0gdGhpcy5fZ2V0UHVibGljS2V5cyhrZXlzKTtcblx0XHRyZXR1cm4gQm9vbGVhbihwdWJsaWNLZXkgJiYgc3VwZXIuZGVsZXRlKHB1YmxpY0tleSkgJiYgdGhpcy5fcHVibGljS2V5cy5kZWxldGUocHJpdmF0ZUtleSkpO1xuXHR9XG5cblx0Y2xlYXIoKSB7XG5cdFx0c3VwZXIuY2xlYXIoKTtcblx0XHR0aGlzLl9zeW1ib2xIYXNoZXMuY2xlYXIoKTtcblx0XHR0aGlzLl9wdWJsaWNLZXlzLmNsZWFyKCk7XG5cdH1cblxuXHRnZXQgW1N5bWJvbC50b1N0cmluZ1RhZ10oKSB7XG5cdFx0cmV0dXJuICdNYW55S2V5c01hcCc7XG5cdH1cblxuXHRnZXQgc2l6ZSgpIHtcblx0XHRyZXR1cm4gc3VwZXIuc2l6ZTtcblx0fVxufVxuIiwiaW1wb3J0IE1hbnlLZXlzTWFwIGZyb20gJ21hbnkta2V5cy1tYXAnO1xuaW1wb3J0IHsgZGVmdSB9IGZyb20gJ2RlZnUnO1xuaW1wb3J0IHsgaXNFeGlzdCB9IGZyb20gJy4vZGV0ZWN0b3JzLm1qcyc7XG5cbmNvbnN0IGdldERlZmF1bHRPcHRpb25zID0gKCkgPT4gKHtcbiAgdGFyZ2V0OiBnbG9iYWxUaGlzLmRvY3VtZW50LFxuICB1bmlmeVByb2Nlc3M6IHRydWUsXG4gIGRldGVjdG9yOiBpc0V4aXN0LFxuICBvYnNlcnZlQ29uZmlnczoge1xuICAgIGNoaWxkTGlzdDogdHJ1ZSxcbiAgICBzdWJ0cmVlOiB0cnVlLFxuICAgIGF0dHJpYnV0ZXM6IHRydWVcbiAgfSxcbiAgc2lnbmFsOiB2b2lkIDAsXG4gIGN1c3RvbU1hdGNoZXI6IHZvaWQgMFxufSk7XG5jb25zdCBtZXJnZU9wdGlvbnMgPSAodXNlclNpZGVPcHRpb25zLCBkZWZhdWx0T3B0aW9ucykgPT4ge1xuICByZXR1cm4gZGVmdSh1c2VyU2lkZU9wdGlvbnMsIGRlZmF1bHRPcHRpb25zKTtcbn07XG5cbmNvbnN0IHVuaWZ5Q2FjaGUgPSBuZXcgTWFueUtleXNNYXAoKTtcbmZ1bmN0aW9uIGNyZWF0ZVdhaXRFbGVtZW50KGluc3RhbmNlT3B0aW9ucykge1xuICBjb25zdCB7IGRlZmF1bHRPcHRpb25zIH0gPSBpbnN0YW5jZU9wdGlvbnM7XG4gIHJldHVybiAoc2VsZWN0b3IsIG9wdGlvbnMpID0+IHtcbiAgICBjb25zdCB7XG4gICAgICB0YXJnZXQsXG4gICAgICB1bmlmeVByb2Nlc3MsXG4gICAgICBvYnNlcnZlQ29uZmlncyxcbiAgICAgIGRldGVjdG9yLFxuICAgICAgc2lnbmFsLFxuICAgICAgY3VzdG9tTWF0Y2hlclxuICAgIH0gPSBtZXJnZU9wdGlvbnMob3B0aW9ucywgZGVmYXVsdE9wdGlvbnMpO1xuICAgIGNvbnN0IHVuaWZ5UHJvbWlzZUtleSA9IFtcbiAgICAgIHNlbGVjdG9yLFxuICAgICAgdGFyZ2V0LFxuICAgICAgdW5pZnlQcm9jZXNzLFxuICAgICAgb2JzZXJ2ZUNvbmZpZ3MsXG4gICAgICBkZXRlY3RvcixcbiAgICAgIHNpZ25hbCxcbiAgICAgIGN1c3RvbU1hdGNoZXJcbiAgICBdO1xuICAgIGNvbnN0IGNhY2hlZFByb21pc2UgPSB1bmlmeUNhY2hlLmdldCh1bmlmeVByb21pc2VLZXkpO1xuICAgIGlmICh1bmlmeVByb2Nlc3MgJiYgY2FjaGVkUHJvbWlzZSkge1xuICAgICAgcmV0dXJuIGNhY2hlZFByb21pc2U7XG4gICAgfVxuICAgIGNvbnN0IGRldGVjdFByb21pc2UgPSBuZXcgUHJvbWlzZShcbiAgICAgIC8vIGJpb21lLWlnbm9yZSBsaW50L3N1c3BpY2lvdXMvbm9Bc3luY1Byb21pc2VFeGVjdXRvcjogYXZvaWQgbmVzdGluZyBwcm9taXNlXG4gICAgICBhc3luYyAocmVzb2x2ZSwgcmVqZWN0KSA9PiB7XG4gICAgICAgIGlmIChzaWduYWw/LmFib3J0ZWQpIHtcbiAgICAgICAgICByZXR1cm4gcmVqZWN0KHNpZ25hbC5yZWFzb24pO1xuICAgICAgICB9XG4gICAgICAgIGNvbnN0IG9ic2VydmVyID0gbmV3IE11dGF0aW9uT2JzZXJ2ZXIoXG4gICAgICAgICAgYXN5bmMgKG11dGF0aW9ucykgPT4ge1xuICAgICAgICAgICAgZm9yIChjb25zdCBfIG9mIG11dGF0aW9ucykge1xuICAgICAgICAgICAgICBpZiAoc2lnbmFsPy5hYm9ydGVkKSB7XG4gICAgICAgICAgICAgICAgb2JzZXJ2ZXIuZGlzY29ubmVjdCgpO1xuICAgICAgICAgICAgICAgIGJyZWFrO1xuICAgICAgICAgICAgICB9XG4gICAgICAgICAgICAgIGNvbnN0IGRldGVjdFJlc3VsdDIgPSBhd2FpdCBkZXRlY3RFbGVtZW50KHtcbiAgICAgICAgICAgICAgICBzZWxlY3RvcixcbiAgICAgICAgICAgICAgICB0YXJnZXQsXG4gICAgICAgICAgICAgICAgZGV0ZWN0b3IsXG4gICAgICAgICAgICAgICAgY3VzdG9tTWF0Y2hlclxuICAgICAgICAgICAgICB9KTtcbiAgICAgICAgICAgICAgaWYgKGRldGVjdFJlc3VsdDIuaXNEZXRlY3RlZCkge1xuICAgICAgICAgICAgICAgIG9ic2VydmVyLmRpc2Nvbm5lY3QoKTtcbiAgICAgICAgICAgICAgICByZXNvbHZlKGRldGVjdFJlc3VsdDIucmVzdWx0KTtcbiAgICAgICAgICAgICAgICBicmVhaztcbiAgICAgICAgICAgICAgfVxuICAgICAgICAgICAgfVxuICAgICAgICAgIH1cbiAgICAgICAgKTtcbiAgICAgICAgc2lnbmFsPy5hZGRFdmVudExpc3RlbmVyKFxuICAgICAgICAgIFwiYWJvcnRcIixcbiAgICAgICAgICAoKSA9PiB7XG4gICAgICAgICAgICBvYnNlcnZlci5kaXNjb25uZWN0KCk7XG4gICAgICAgICAgICByZXR1cm4gcmVqZWN0KHNpZ25hbC5yZWFzb24pO1xuICAgICAgICAgIH0sXG4gICAgICAgICAgeyBvbmNlOiB0cnVlIH1cbiAgICAgICAgKTtcbiAgICAgICAgY29uc3QgZGV0ZWN0UmVzdWx0ID0gYXdhaXQgZGV0ZWN0RWxlbWVudCh7XG4gICAgICAgICAgc2VsZWN0b3IsXG4gICAgICAgICAgdGFyZ2V0LFxuICAgICAgICAgIGRldGVjdG9yLFxuICAgICAgICAgIGN1c3RvbU1hdGNoZXJcbiAgICAgICAgfSk7XG4gICAgICAgIGlmIChkZXRlY3RSZXN1bHQuaXNEZXRlY3RlZCkge1xuICAgICAgICAgIHJldHVybiByZXNvbHZlKGRldGVjdFJlc3VsdC5yZXN1bHQpO1xuICAgICAgICB9XG4gICAgICAgIG9ic2VydmVyLm9ic2VydmUodGFyZ2V0LCBvYnNlcnZlQ29uZmlncyk7XG4gICAgICB9XG4gICAgKS5maW5hbGx5KCgpID0+IHtcbiAgICAgIHVuaWZ5Q2FjaGUuZGVsZXRlKHVuaWZ5UHJvbWlzZUtleSk7XG4gICAgfSk7XG4gICAgdW5pZnlDYWNoZS5zZXQodW5pZnlQcm9taXNlS2V5LCBkZXRlY3RQcm9taXNlKTtcbiAgICByZXR1cm4gZGV0ZWN0UHJvbWlzZTtcbiAgfTtcbn1cbmFzeW5jIGZ1bmN0aW9uIGRldGVjdEVsZW1lbnQoe1xuICB0YXJnZXQsXG4gIHNlbGVjdG9yLFxuICBkZXRlY3RvcixcbiAgY3VzdG9tTWF0Y2hlclxufSkge1xuICBjb25zdCBlbGVtZW50ID0gY3VzdG9tTWF0Y2hlciA/IGN1c3RvbU1hdGNoZXIoc2VsZWN0b3IpIDogdGFyZ2V0LnF1ZXJ5U2VsZWN0b3Ioc2VsZWN0b3IpO1xuICByZXR1cm4gYXdhaXQgZGV0ZWN0b3IoZWxlbWVudCk7XG59XG5jb25zdCB3YWl0RWxlbWVudCA9IGNyZWF0ZVdhaXRFbGVtZW50KHtcbiAgZGVmYXVsdE9wdGlvbnM6IGdldERlZmF1bHRPcHRpb25zKClcbn0pO1xuXG5leHBvcnQgeyBjcmVhdGVXYWl0RWxlbWVudCwgZ2V0RGVmYXVsdE9wdGlvbnMsIHdhaXRFbGVtZW50IH07XG4iXSwibmFtZXMiOlsiZGVmaW5pdGlvbiIsInJlc3VsdCIsImNvbnRlbnQiLCJ0aGlzIiwibW9kdWxlIiwicHJveHlUYXJnZXQiLCJ2YWx1ZSIsIm1lc3NhZ2UiLCJwcmludCIsImxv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
