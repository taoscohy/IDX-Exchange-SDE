-- MySQL 8.0.13+. Run once after the existing indexes.sql.
-- The imported active_check column has a legacy zero-date default.
SET @previous_sql_mode = @@SESSION.sql_mode;
SET SESSION sql_mode = REPLACE(REPLACE(@previous_sql_mode, 'NO_ZERO_DATE', ''), 'NO_ZERO_IN_DATE', '');

CREATE INDEX idx_city_price
ON rets_property ((LOWER(TRIM(L_City))), L_SystemPrice);

CREATE INDEX idx_zip_price
ON rets_property (L_Zip, L_SystemPrice);

SET SESSION sql_mode = @previous_sql_mode;
