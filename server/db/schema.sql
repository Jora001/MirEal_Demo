-- MirEal database schema (MySQL 8+). Applied automatically when the server starts.

CREATE TABLE IF NOT EXISTS transformers (
  id          VARCHAR(20)   NOT NULL PRIMARY KEY,
  name        VARCHAR(60)   NOT NULL,
  district    VARCHAR(60)   NOT NULL,
  lat         DECIMAL(9,6)  NOT NULL,
  lng         DECIMAL(9,6)  NOT NULL,
  homes       INT           NOT NULL,
  rated_a     DECIMAL(8,2)  NOT NULL COMMENT 'rated current, A',
  factor      DECIMAL(4,2)  NOT NULL COMMENT 'district load factor (simulation)',
  sensor_seen TINYINT(1)    NOT NULL DEFAULT 0 COMMENT 'a real ESP32 sensor has reported'
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

-- 15-minute averages. Kept indefinitely (the server keeps only the last 14 days in memory).
CREATE TABLE IF NOT EXISTS load_history (
  transformer_id VARCHAR(20)  NOT NULL,
  t              DATETIME     NOT NULL COMMENT 'start of the 15-minute interval, UTC',
  load_pct       DECIMAL(6,2) NOT NULL,
  voltage_v      DECIMAL(6,2) NOT NULL,
  temp_c         DECIMAL(5,2) NOT NULL,
  outage_min     TINYINT      NOT NULL DEFAULT 0,
  PRIMARY KEY (transformer_id, t),
  KEY idx_load_history_t (t),
  CONSTRAINT fk_load_history_tr FOREIGN KEY (transformer_id) REFERENCES transformers (id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TABLE IF NOT EXISTS incidents (
  id             INT          NOT NULL PRIMARY KEY,
  transformer_id VARCHAR(20)  NOT NULL,
  started_at     DATETIME(3)  NOT NULL,
  ended_at       DATETIME(3)  NULL,
  cause          ENUM('overload', 'line_fault', 'external') NOT NULL,
  what           VARCHAR(255) NOT NULL,
  how            VARCHAR(255) NOT NULL,
  why            VARCHAR(255) NOT NULL,
  peak           INT          NOT NULL,
  temp_c         INT          NOT NULL,
  series         JSON         NULL COMMENT 'readings around the incident',
  KEY idx_incidents_tr (transformer_id, started_at),
  CONSTRAINT fk_incidents_tr FOREIGN KEY (transformer_id) REFERENCES transformers (id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

-- "Now" alerts. Forecast alerts are not stored: they are recomputed from the forecast.
CREATE TABLE IF NOT EXISTS alerts (
  id             INT          NOT NULL PRIMARY KEY,
  transformer_id VARCHAR(20)  NOT NULL,
  created_at     DATETIME(3)  NOT NULL,
  level          ENUM('yellow', 'red') NOT NULL,
  text           VARCHAR(255) NOT NULL,
  repeats        INT          NOT NULL DEFAULT 1,
  sensor_lost    TINYINT(1)   NOT NULL DEFAULT 0,
  KEY idx_alerts_created (created_at),
  CONSTRAINT fk_alerts_tr FOREIGN KEY (transformer_id) REFERENCES transformers (id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;
