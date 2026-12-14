// The ordering tests place many cash orders from one made-up phone number, and
// share a database with whatever is already there. The limit is not what they test.
process.env.COD_OPEN_ORDER_LIMIT = '100000';
