import * as Sentry from "@sentry/react";

export function initializeMonitoring() {
  const dsn = import.meta.env.VITE_SENTRY_DSN;
  if (!dsn) return;

  Sentry.init({
    dsn,
    environment: import.meta.env.MODE,
    sendDefaultPii: false,
    maxBreadcrumbs: 0,
    beforeSend(event) {
      delete event.user;
      if (event.request) {
        delete event.request.data;
        delete event.request.cookies;
        if (event.request.url) {
          const requestUrl = new URL(event.request.url, window.location.origin);
          event.request.url = `${requestUrl.origin}${requestUrl.pathname}`;
        }
        if (event.request.headers) {
          event.request.headers = {};
        }
      }
      return event;
    },
  });
}

export { Sentry };
