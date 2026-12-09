const router = require('express').Router();
const jwt = require('jsonwebtoken');
const bcrypt = require('bcryptjs');
const { z } = require('zod');
const { User, Doctor, Patient } = require('./models');

const esc = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
const fail = (status, message) => Object.assign(new Error(message), { status });
const range = (q) => {
  const r = {};
  if (q.from) r.$gte = new Date(q.from);
  if (q.to) { const d = new Date(q.to); d.setHours(23, 59, 59, 999); r.$lte = d; }
  return Object.keys(r).length ? r : undefined;
};
async function paginate(Model, filter, q, populate) {
  const page = Math.max(1, +q.page || 1), limit = Math.min(50, Math.max(1, +q.limit || 10));
  let query = Model.find(filter).sort({ createdAt: -1 }).skip((page - 1) * limit).limit(limit).lean();
  if (populate) query = query.populate(populate, 'name specialization');
  const [items, total] = await Promise.all([query, Model.countDocuments(filter)]);
  return { items, total, page, pages: Math.max(1, Math.ceil(total / limit)) };
}

// ---------- Auth ----------
router.post('/auth/login', async (req, res) => {
  const { email, password } = z.object({ email: z.string().email(), password: z.string().min(1) }).parse(req.body);
  const user = await User.findOne({ email });
  if (!user || !(await bcrypt.compare(password, user.password))) throw fail(401, 'Invalid email or password');
  res.json({ token: jwt.sign({ id: user._id }, process.env.JWT_SECRET, { expiresIn: '1d' }), email: user.email });
});
router.use((req, res, next) => {
  try { jwt.verify((req.headers.authorization || '').replace('Bearer ', ''), process.env.JWT_SECRET); next(); }
  catch { next(fail(401, 'Unauthorized')); }
});

// ---------- Doctors ----------
const doctorBody = z.object({
  name: z.string().trim().min(2), specialization: z.string().trim().min(2), hospital: z.string().trim().min(2),
  phone: z.string().trim().min(6), email: z.string().trim().email(),
});
router.get('/doctors/options', async (req, res) => res.json(await Doctor.find().select('name specialization').sort({ name: 1 }).limit(500).lean()));
router.get('/doctors/specializations', async (req, res) => res.json(await Doctor.distinct('specialization')));
router.get('/doctors', async (req, res) => {
  const { q, specialization, hospital } = req.query, f = {};
  if (q) { const r = new RegExp(esc(q), 'i'); f.$or = [{ name: r }, { hospital: r }, { email: r }]; }
  if (specialization) f.specialization = specialization;
  if (hospital) f.hospital = new RegExp(esc(hospital), 'i');
  if (range(req.query)) f.createdAt = range(req.query);
  res.json(await paginate(Doctor, f, req.query));
});
router.get('/doctors/:id', async (req, res) => {
  const d = await Doctor.findById(req.params.id).lean();
  if (!d) throw fail(404, 'Doctor not found');
  res.json(d);
});
router.post('/doctors', async (req, res) => res.status(201).json(await Doctor.create(doctorBody.parse(req.body))));
router.delete('/doctors/:id', async (req, res) => {
  const d = await Doctor.findByIdAndDelete(req.params.id);
  if (!d) throw fail(404, 'Doctor not found');
  await Patient.deleteMany({ doctor: d._id });
  res.json({ ok: true });
});

// ---------- Patients ----------
const patientBody = z.object({
  name: z.string().trim().min(2), age: z.coerce.number().int().min(0).max(130), condition: z.string().trim().min(2),
  phone: z.string().trim().optional().default(''), doctor: z.string().regex(/^[a-f\d]{24}$/i, 'Invalid doctor'),
});
router.get('/patients/conditions', async (req, res) => res.json(await Patient.distinct('condition')));
router.get('/patients', async (req, res) => {
  const { q, doctor, condition } = req.query, f = {};
  if (q) f.name = new RegExp(esc(q), 'i');
  if (doctor) f.doctor = doctor;
  if (condition) f.condition = condition;
  if (range(req.query)) f.createdAt = range(req.query);
  res.json(await paginate(Patient, f, req.query, 'doctor'));
});
router.post('/patients', async (req, res) => {
  const body = patientBody.parse(req.body);
  if (!(await Doctor.exists({ _id: body.doctor }))) throw fail(404, 'Doctor not found');
  res.status(201).json(await Patient.create(body));
});
router.put('/patients/:id', async (req, res) => {
  const p = await Patient.findByIdAndUpdate(req.params.id, patientBody.parse(req.body), { new: true });
  if (!p) throw fail(404, 'Patient not found');
  res.json(p);
});
router.delete('/patients/:id', async (req, res) => {
  if (!(await Patient.findByIdAndDelete(req.params.id))) throw fail(404, 'Patient not found');
  res.json({ ok: true });
});

// ---------- Dashboard ----------
router.get('/dashboard', async (req, res) => {
  const since = new Date(Date.now() - 29 * 864e5); since.setHours(0, 0, 0, 0);
  const [doctors, patients, perDoctor, daily, conditions] = await Promise.all([
    Doctor.estimatedDocumentCount(), Patient.estimatedDocumentCount(),
    Patient.aggregate([{ $group: { _id: '$doctor', count: { $sum: 1 } } }, { $sort: { count: -1 } }, { $limit: 10 },
      { $lookup: { from: 'doctors', localField: '_id', foreignField: '_id', as: 'd' } },
      { $project: { count: 1, name: { $arrayElemAt: ['$d.name', 0] } } }]),
    Patient.aggregate([{ $match: { createdAt: { $gte: since } } },
      { $group: { _id: { $dateToString: { format: '%Y-%m-%d', date: '$createdAt' } }, count: { $sum: 1 } } }, { $sort: { _id: 1 } }]),
    Patient.aggregate([{ $group: { _id: '$condition', count: { $sum: 1 } } }, { $sort: { count: -1 } }, { $limit: 6 }]),
  ]);
  res.json({ doctors, patients, perDoctor, daily, conditions });
});
module.exports = router;
