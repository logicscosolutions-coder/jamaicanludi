// Shows table alerts and brings the game forward when one is tapped.
self.addEventListener('notificationclick', event => {
  event.notification.close();
  event.waitUntil(self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then(list => {
    const url = event.notification.data?.url;
    const tab = list.find(c => c.url === url);
    return tab ? tab.focus() : url ? self.clients.openWindow(url) : undefined;
  }));
});
