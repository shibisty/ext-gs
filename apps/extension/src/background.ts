// Клик по значку расширения открывает просмотрщик во вкладке (Chrome — service worker, Firefox — фоновый скрипт).
chrome.action.onClicked.addListener(() => {
  void chrome.tabs.create({ url: chrome.runtime.getURL('viewer.html') });
});

// После установки — окно с приветствием: сначала настройки специальных возможностей, затем тур по окну.
chrome.runtime.onInstalled.addListener((d) => {
  if (d.reason === 'install') void chrome.tabs.create({ url: chrome.runtime.getURL('viewer.html?welcome') });
});
