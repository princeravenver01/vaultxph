-- VaultX PH MySQL Schema
-- Compatible with MySQL 8.0+ / MariaDB (Hostinger)

CREATE DATABASE IF NOT EXISTS vaultxph_db
  CHARACTER SET utf8mb4
  COLLATE utf8mb4_unicode_ci;

USE vaultxph_db;

CREATE TABLE IF NOT EXISTS users (
  id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  first_name VARCHAR(100) NOT NULL,
  last_name VARCHAR(100) NOT NULL,
  username VARCHAR(60) NOT NULL UNIQUE,
  email VARCHAR(191) NOT NULL UNIQUE,
  mobile_number VARCHAR(30) NOT NULL,
  password_hash VARCHAR(255) NOT NULL,
  role ENUM('super_admin', 'admin', 'user') NOT NULL DEFAULT 'user',
  referral_code VARCHAR(50) NULL UNIQUE,
  referred_by VARCHAR(50) NULL,
  email_verified TINYINT(1) NOT NULL DEFAULT 0,
  otp_code VARCHAR(10) NULL,
  otp_expires_at DATETIME NULL,
  two_factor_enabled TINYINT(1) NOT NULL DEFAULT 0,
  two_factor_secret VARCHAR(128) NULL,
  pending_two_factor_secret VARCHAR(128) NULL,
  api_keys LONGTEXT NULL,
  payout_accounts LONGTEXT NULL,
  status ENUM('pending', 'active', 'suspended') NOT NULL DEFAULT 'pending',
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  INDEX idx_users_role (role),
  INDEX idx_users_referral (referral_code),
  INDEX idx_users_referred_by (referred_by)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS platform_settings (
  setting_key VARCHAR(80) PRIMARY KEY,
  setting_value VARCHAR(255) NOT NULL,
  updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS packages (
  id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  slug VARCHAR(60) NOT NULL UNIQUE,
  name VARCHAR(80) NOT NULL,
  price_usd DECIMAL(12, 2) NOT NULL,
  starting_rate DECIMAL(6, 3) NOT NULL,
  max_rate DECIMAL(6, 3) NOT NULL,
  increment_days INT UNSIGNED NOT NULL DEFAULT 5,
  max_earning_pct DECIMAL(6, 2) NOT NULL DEFAULT 300.00,
  has_custom_rules TINYINT(1) NOT NULL DEFAULT 0,
  custom_min_withdraw_usd DECIMAL(10, 2) NULL,
  custom_max_earning_pct DECIMAL(6, 2) NULL,
  is_popular TINYINT(1) NOT NULL DEFAULT 0,
  is_active TINYINT(1) NOT NULL DEFAULT 1,
  sort_order INT NOT NULL DEFAULT 0,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS user_packages (
  id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  uid VARCHAR(40) NOT NULL UNIQUE,
  user_id BIGINT UNSIGNED NOT NULL,
  package_id BIGINT UNSIGNED NULL,
  -- Immutable snapshots captured at purchase time
  package_name VARCHAR(80) NOT NULL,
  amount_usd DECIMAL(12, 2) NOT NULL,
  starting_rate DECIMAL(6, 3) NOT NULL,
  max_rate DECIMAL(6, 3) NOT NULL,
  increment_days INT UNSIGNED NOT NULL DEFAULT 5,
  max_earning_pct DECIMAL(6, 2) NOT NULL DEFAULT 300.00,
  max_earning_usd DECIMAL(12, 2) NOT NULL,
  min_withdraw_usd DECIMAL(10, 2) NOT NULL DEFAULT 5.00,
  current_rate DECIMAL(6, 3) NOT NULL,
  streak_days INT UNSIGNED NOT NULL DEFAULT 1,
  days_elapsed INT UNSIGNED NOT NULL DEFAULT 0,
  total_earned_usd DECIMAL(12, 2) NOT NULL DEFAULT 0.00,
  available_profit_usd DECIMAL(12, 2) NOT NULL DEFAULT 0.00,
  payment_method ENUM('crypto_trc20', 'gcash_api') NOT NULL,
  payment_reference VARCHAR(128) NULL,
  receipt_image LONGTEXT NULL,
  status ENUM('pending_approval', 'active', 'completed', 'rejected') NOT NULL DEFAULT 'pending_approval',
  activated_at DATETIME NULL,
  last_accrual_at DATETIME NULL,
  next_accrual_at DATETIME NULL,
  completed_at DATETIME NULL,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE,
  INDEX idx_up_user_status (user_id, status)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS referral_bonuses (
  id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  beneficiary_user_id BIGINT UNSIGNED NOT NULL,
  source_user_id BIGINT UNSIGNED NOT NULL,
  user_package_id BIGINT UNSIGNED NOT NULL,
  level TINYINT UNSIGNED NOT NULL,
  bonus_pct DECIMAL(5, 2) NOT NULL,
  bonus_usd DECIMAL(12, 2) NOT NULL,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  UNIQUE KEY uniq_pkg_level (user_package_id, level),
  FOREIGN KEY (beneficiary_user_id) REFERENCES users(id) ON DELETE CASCADE,
  FOREIGN KEY (source_user_id) REFERENCES users(id) ON DELETE CASCADE,
  INDEX idx_rb_beneficiary (beneficiary_user_id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS vaultx_kv_store (
  store_key VARCHAR(80) PRIMARY KEY,
  store_value LONGTEXT NOT NULL,
  updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
  FOREIGN KEY (user_package_id) REFERENCES user_packages(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

