-- Hourly aggregate totals. slot = Unix epoch hour (UTC), converted to Berlin time for display.
-- visitors = distinct daily pseudonyms with at least one request in that hour.
CREATE TABLE visitor_hourly (
  slot INTEGER PRIMARY KEY, visitors INTEGER NOT NULL DEFAULT 0,
  visits INTEGER NOT NULL DEFAULT 0, requests INTEGER NOT NULL DEFAULT 0
);
CREATE TRIGGER visitor_hourly_first AFTER INSERT ON visitor_groups BEGIN
  INSERT INTO visitor_hourly(slot,visitors,visits,requests) VALUES(NEW.last_seen/60,1,1,1)
  ON CONFLICT(slot) DO UPDATE SET visitors=visitors+1, visits=visits+1, requests=requests+1;
END;
CREATE TRIGGER visitor_hourly_again AFTER UPDATE ON visitor_groups
WHEN NEW.requests>OLD.requests BEGIN
  INSERT INTO visitor_hourly(slot,visitors,visits,requests)
  VALUES(NEW.last_seen/60, CASE WHEN NEW.last_seen/60>OLD.last_seen/60 THEN 1 ELSE 0 END,
    NEW.visits-OLD.visits, NEW.requests-OLD.requests)
  ON CONFLICT(slot) DO UPDATE SET visitors=visitors+excluded.visitors,
    visits=visits+excluded.visits, requests=requests+excluded.requests;
END;
