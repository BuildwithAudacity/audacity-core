-- Truck pools (and future product) email waitlist persistence.
CREATE TABLE IF NOT EXISTS waitlist (
    id BIGSERIAL PRIMARY KEY,
    email TEXT NOT NULL,
    product TEXT NOT NULL DEFAULT 'truck-pools',
    source TEXT NOT NULL DEFAULT 'audacitydao.com',
    created_at BIGINT NOT NULL,
    UNIQUE (email, product)
);

CREATE INDEX IF NOT EXISTS waitlist_product_idx ON waitlist (product, created_at DESC);
