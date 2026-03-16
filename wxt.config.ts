import { defineConfig } from 'wxt';

export default defineConfig({
  manifest: {
    name: "Douban Movie Scraper",
    description: "A frontend scraper for Douban movies to collect data for graduation thesis.",
    version: "1.1.0",
    permissions: [
      "storage",
      "downloads",
      "unlimitedStorage",
      "notifications",
      "activeTab",
      "scripting",
      "tabs"
    ],
    host_permissions: [
      "*://movie.douban.com/*",
      "*://www.douban.com/*"
    ],
    action: {
      default_title: "Douban Movie Scraper",
    },
  },
});
