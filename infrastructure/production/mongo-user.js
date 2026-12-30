// Runs once, when the database is created. The application does not use the root user.
db.getSiblingDB('knowledgeflow').createUser({
  user: 'knowledgeflow',
  pwd: process.env.MONGO_APP_PASSWORD,
  roles: [{ role: 'readWrite', db: 'knowledgeflow' }],
});
