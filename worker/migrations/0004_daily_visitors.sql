-- Short-lived pseudonyms, separate from reports. Only aggregate totals survive rollover.
CREATE TABLE visitor_keys (day TEXT PRIMARY KEY, secret TEXT NOT NULL);
CREATE TABLE visitor_groups (
  day TEXT NOT NULL, token TEXT NOT NULL, requests INTEGER NOT NULL DEFAULT 1,
  visits INTEGER NOT NULL DEFAULT 1, last_seen INTEGER NOT NULL,
  PRIMARY KEY(day,token)
);
CREATE TABLE visitor_daily (
  day TEXT PRIMARY KEY, estimated_visitors INTEGER NOT NULL DEFAULT 0,
  visits INTEGER NOT NULL DEFAULT 0, repeat_visitors INTEGER NOT NULL DEFAULT 0,
  requests INTEGER NOT NULL DEFAULT 0
);
CREATE TRIGGER visitor_first AFTER INSERT ON visitor_groups BEGIN
  INSERT INTO visitor_daily(day,estimated_visitors,visits,repeat_visitors,requests)
  VALUES(NEW.day,1,1,0,1)
  ON CONFLICT(day) DO UPDATE SET estimated_visitors=estimated_visitors+1,
    visits=visits+1, requests=requests+1;
END;
CREATE TRIGGER visitor_again AFTER UPDATE ON visitor_groups BEGIN
  UPDATE visitor_daily SET requests=requests+NEW.requests-OLD.requests,
    visits=visits+NEW.visits-OLD.visits,
    repeat_visitors=repeat_visitors+CASE WHEN OLD.visits=1 AND NEW.visits>1 THEN 1 ELSE 0 END
  WHERE day=NEW.day;
END;
