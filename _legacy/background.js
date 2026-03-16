chrome.runtime.onMessage.addListener((request, sender, sendResponse) => {
  if (request.action === 'scrapingFinished') {
    chrome.notifications.create({
      type: 'basic',
      iconUrl: 'icons/icon48.png',
      title: 'Douban Scraper',
      message: 'Scraping finished successfully!'
    });
  }
});
