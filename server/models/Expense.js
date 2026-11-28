import mongoose from "mongoose";

const expenseSchema = new mongoose.Schema(
  {
    user: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
      required: true,
    },
    amount: { type: Number, required: true, min: 0 },
    description: { type: String, required: true, trim: true },
    category: { type: String, trim: true, default: "Uncategorized" },
    categorySource: {
      type: String,
      enum: ["manual", "auto", "uncategorized"],
      default: "manual",
    },
    categoryConfidence: { type: Number, min: 0, max: 1 },
    date: { type: Date, default: Date.now },
  },
  { timestamps: true }
);

export default mongoose.model("Expense", expenseSchema);