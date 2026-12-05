-- Campus Hunt Round 1 — MySQL Schema (normalized)
-- Run: mysql -u root -p < server/schema.sql
-- Or from the server folder: node src/schema.js (runs this file automatically)

CREATE DATABASE IF NOT EXISTS campus_hunt CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;
USE campus_hunt;

-- --------------------------------------------------------
-- Teams (registered candidates, imported via CSV)
-- --------------------------------------------------------
CREATE TABLE IF NOT EXISTS teams (
  team_id VARCHAR(50) NOT NULL,
  team_name VARCHAR(255) NOT NULL,
  member_1 VARCHAR(255) DEFAULT NULL,
  member_2 VARCHAR(255) DEFAULT NULL,
  total_score INT NOT NULL DEFAULT 0,
  claimed_qr_count INT NOT NULL DEFAULT 0,
  last_scored_at BIGINT DEFAULT NULL,
  created_at BIGINT NOT NULL,
  updated_at BIGINT NOT NULL,
  PRIMARY KEY (team_id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- --------------------------------------------------------
-- QR Codes (50 checkpoints QR-01 .. QR-50)
-- --------------------------------------------------------
CREATE TABLE IF NOT EXISTS qr_codes (
  qr_id VARCHAR(20) NOT NULL,
  qr_number INT NOT NULL,
  token VARCHAR(100) NOT NULL,
  status ENUM('AVAILABLE','LOCKED_IN_PROGRESS','COMPLETED') NOT NULL DEFAULT 'AVAILABLE',
  locked_by_team_id VARCHAR(50) DEFAULT NULL,
  locked_by_team_name VARCHAR(255) DEFAULT NULL,
  locked_at BIGINT DEFAULT NULL,
  lock_expires_at BIGINT DEFAULT NULL,
  claimed_by_team_id VARCHAR(50) DEFAULT NULL,
  claimed_by_team_name VARCHAR(255) DEFAULT NULL,
  completed_at BIGINT DEFAULT NULL,
  question_points_awarded INT NOT NULL DEFAULT 0,
  total_points_awarded INT NOT NULL DEFAULT 0,
  submission_results JSON DEFAULT NULL,
  created_at BIGINT NOT NULL,
  updated_at BIGINT NOT NULL,
  PRIMARY KEY (qr_id),
  UNIQUE KEY uk_token (token),
  KEY idx_qr_number (qr_number),
  KEY idx_status (status),
  KEY idx_locked_by_team (locked_by_team_id),
  KEY idx_claimed_by_team (claimed_by_team_id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- --------------------------------------------------------
-- Questions (3 per QR code: Easy +2, Medium +3, Hard +4)
-- --------------------------------------------------------
CREATE TABLE IF NOT EXISTS questions (
  id INT NOT NULL AUTO_INCREMENT,
  qr_id VARCHAR(20) NOT NULL,
  difficulty ENUM('Easy','Medium','Hard') NOT NULL,
  points INT NOT NULL,
  q_order INT NOT NULL,
  question_text TEXT NOT NULL,
  option_a VARCHAR(255) DEFAULT NULL,
  option_b VARCHAR(255) DEFAULT NULL,
  option_c VARCHAR(255) DEFAULT NULL,
  option_d VARCHAR(255) DEFAULT NULL,
  correct_answer VARCHAR(255) NOT NULL,
  created_at BIGINT NOT NULL,
  PRIMARY KEY (id),
  FOREIGN KEY (qr_id) REFERENCES qr_codes(qr_id) ON DELETE CASCADE,
  KEY idx_qr_id (qr_id),
  KEY idx_qr_order (qr_id, q_order)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- --------------------------------------------------------
-- Scan Activity (audit log of every QR scan attempt)
-- --------------------------------------------------------
CREATE TABLE IF NOT EXISTS scan_activity (
  id INT NOT NULL AUTO_INCREMENT,
  qr_id VARCHAR(20) DEFAULT NULL,
  team_id VARCHAR(50) DEFAULT NULL,
  token VARCHAR(100) NOT NULL,
  scanned_at BIGINT NOT NULL,
  result ENUM(
    'LOCKED',
    'RESUMED',
    'LOCKED_BY_OTHER',
    'ALREADY_CLAIMED',
    'INVALID_QR',
    'EMPTY_INPUT',
    'NOT_FOUND',
    'ERROR'
  ) NOT NULL,
  ip_address VARCHAR(45) DEFAULT NULL,
  user_agent TEXT DEFAULT NULL,
  created_at BIGINT NOT NULL,
  PRIMARY KEY (id),
  FOREIGN KEY (qr_id) REFERENCES qr_codes(qr_id),
  FOREIGN KEY (team_id) REFERENCES teams(team_id),
  KEY idx_qr_id (qr_id),
  KEY idx_team_id (team_id),
  KEY idx_scanned_at (scanned_at)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
