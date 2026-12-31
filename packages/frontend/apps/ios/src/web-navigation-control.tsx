import { LiveData } from '@nota/infra';

import { NavigationGesture } from './plugins/navigation-gesture';

export const enableNavigationGesture$ = new LiveData(false);

// Let WKWebView own the back swipe so taps near the screen edge reach the app.
enableNavigationGesture$.subscribe(enabled => {
  const update = enabled
    ? NavigationGesture.enable()
    : NavigationGesture.disable();
  update.catch(console.error);
});
