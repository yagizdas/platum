-- No event rows, visitor identifiers, IPs, headers, referrers or query strings.
CREATE TABLE traffic_daily (
  day TEXT NOT NULL,
  metric TEXT NOT NULL CHECK (metric IN ('availability_requests','page_requests')),
  bucket TEXT NOT NULL,
  requests INTEGER NOT NULL CHECK (requests > 0),
  PRIMARY KEY (day,metric,bucket),
  CHECK ((metric = 'availability_requests' AND bucket IN ('arcisstr','garching'))
      OR (metric = 'page_requests' AND bucket IN ('landing','menu')))
);
