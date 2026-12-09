require('dns').setServers(['8.8.8.8', '1.1.1.1']);
require('dotenv').config();
require('dotenv').config();
const express = require('express'), cors = require('cors'), mongoose = require('mongoose'), bcrypt = require('bcryptjs');
const { User } = require('./models');
const app = express();
app.use(cors({ origin: process.env.CLIENT_URL }));
app.use(express.json());
app.use('/api', require('./routes'));
app.use((err, req, res, next) => {
  if (err.name === 'ZodError') return res.status(400).json({ message: 'Validation failed', errors: err.issues.map((i) => `${i.path.join('.')}: ${i.message}`) });
  if (err.name === 'CastError') return res.status(400).json({ message: 'Invalid id' });
  if (!err.status) console.error(err);
  res.status(err.status || 500).json({ message: err.status ? err.message : 'Server error' });
});
(async () => {
  await mongoose.connect(process.env.MONGODB_URI);
  const { ADMIN_EMAIL: e, ADMIN_PASSWORD: p } = process.env;
  if (e && p && !(await User.exists({ email: e }))) await User.create({ email: e, password: await bcrypt.hash(p, 10) });
  app.listen(process.env.PORT || 5000, () => console.log('API running'));
})();
