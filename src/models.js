const mongoose = require('mongoose');
const { Schema } = mongoose;
const User = mongoose.model('User', new Schema({ email: { type: String, unique: true, required: true }, password: { type: String, required: true } }, { timestamps: true }));

const doctorSchema = new Schema({
  name: { type: String, required: true, trim: true },
  specialization: { type: String, required: true, trim: true },
  hospital: { type: String, required: true, trim: true },
  phone: { type: String, required: true, trim: true },
  email: { type: String, required: true, lowercase: true, trim: true },
}, { timestamps: true });
doctorSchema.index({ createdAt: -1 });
doctorSchema.index({ specialization: 1, createdAt: -1 });
doctorSchema.index({ name: 1 });

const patientSchema = new Schema({
  name: { type: String, required: true, trim: true },
  age: { type: Number, required: true, min: 0, max: 130 },
  condition: { type: String, required: true, trim: true },
  phone: { type: String, trim: true, default: '' },
  doctor: { type: Schema.Types.ObjectId, ref: 'Doctor', required: true },
}, { timestamps: true });
patientSchema.index({ doctor: 1, createdAt: -1 });
patientSchema.index({ condition: 1, createdAt: -1 });
patientSchema.index({ createdAt: -1 });
patientSchema.index({ name: 1 });

module.exports = { User, Doctor: mongoose.model('Doctor', doctorSchema), Patient: mongoose.model('Patient', patientSchema) };
