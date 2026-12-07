-- Invoice numbers must be allocated atomically across POS and storefront sales.
CREATE SEQUENCE IF NOT EXISTS "invoice_number_seq" START WITH 1000 INCREMENT BY 1;
