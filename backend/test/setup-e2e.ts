// The tests share a user and send many requests in the same minute
process.env.RATE_LIMIT_API_PER_MINUTE = '100000';
process.env.RATE_LIMIT_AI_PER_MINUTE = '100000';
process.env.RATE_LIMIT_AI_PER_DAY = '100000';
process.env.RATE_LIMIT_UPLOADS_PER_HOUR = '100000';
