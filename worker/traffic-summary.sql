-- Private: run in the Cloudflare D1 console or with Wrangler. No public API.
SELECT day,
  SUM(CASE WHEN metric='page_requests' AND bucket='landing' THEN requests ELSE 0 END) AS landing_page_requests,
  SUM(CASE WHEN metric='page_requests' AND bucket='menu' THEN requests ELSE 0 END) AS menu_page_requests,
  SUM(CASE WHEN metric='availability_requests' AND bucket='arcisstr' THEN requests ELSE 0 END) AS arcis_availability_requests,
  SUM(CASE WHEN metric='availability_requests' AND bucket='garching' THEN requests ELSE 0 END) AS garching_availability_requests
FROM traffic_daily
WHERE day >= date('now','-89 days')
GROUP BY day ORDER BY day DESC;
