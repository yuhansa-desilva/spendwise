import express from "express";
import mongoose from "mongoose";
import Expense from "../models/Expense.js";
import auth from "../middleware/auth.js";
import { categorize } from "../services/mlClient.js";

const router = express.Router();

// Every route in this file requires a valid token
router.use(auth);

// POST /api/expenses  -> add an expense
// If no category is given, the ML service suggests one.
router.post("/", async (req, res) => {
  try {
    const { amount, description, category, date } = req.body;

    if (
      amount === undefined ||
      typeof description !== "string" ||
      !description.trim()
    ) {
      return res
        .status(400)
        .json({ message: "Amount and description are required" });
    }

    let finalCategory;
    let categorySource = "manual";
    let categoryConfidence;

    if (typeof category === "string" && category.trim() !== "") {
      // The user chose a category themselves
      finalCategory = category.trim();
    } else {
      // No category given: ask the ML service for a suggestion
      const prediction = await categorize(description.trim());

      if (prediction && prediction.confident) {
        finalCategory = prediction.category;
        categorySource = "auto";
        categoryConfidence = prediction.confidence;
      } else {
        finalCategory = "Uncategorized";
        categorySource = "uncategorized";
        if (prediction) categoryConfidence = prediction.confidence;
      }
    }

    const expense = await Expense.create({
      user: req.userId,
      amount,
      description,
      category: finalCategory,
      categorySource,
      categoryConfidence,
      date,
    });

    res.status(201).json(expense);
  } catch (err) {
    console.error(err);
    if (err.name === "ValidationError") {
      return res.status(400).json({ message: err.message });
    }
    res.status(500).json({ message: "Server error" });
  }
});

// GET /api/expenses  -> list my expenses, newest first
router.get("/", async (req, res) => {
  try {
    const expenses = await Expense.find({ user: req.userId }).sort({
      date: -1,
    });
    res.json(expenses);
  } catch (err) {
    console.error(err);
    res.status(500).json({ message: "Server error" });
  }
});

// GET /api/expenses/summary?month=2026-11  -> totals for the dashboard
router.get("/summary", async (req, res) => {
  try {
    const userId = new mongoose.Types.ObjectId(req.userId);

    // Month in the form YYYY-MM. If missing, use the current month (UTC).
    const now = new Date();
    const currentMonth = `${now.getUTCFullYear()}-${String(
      now.getUTCMonth() + 1
    ).padStart(2, "0")}`;
    const monthParam = req.query.month || currentMonth;

    if (!/^\d{4}-(0[1-9]|1[0-2])$/.test(monthParam)) {
      return res
        .status(400)
        .json({ message: "Month must look like 2026-11" });
    }

    const [year, month] = monthParam.split("-").map(Number);
    const start = new Date(Date.UTC(year, month - 1, 1));
    const end = new Date(Date.UTC(year, month, 1));

    // Spending per category inside the chosen month
    const byCategory = await Expense.aggregate([
      { $match: { user: userId, date: { $gte: start, $lt: end } } },
      {
        $group: {
          _id: "$category",
          total: { $sum: "$amount" },
          count: { $sum: 1 },
        },
      },
      { $sort: { total: -1 } },
    ]);

    // Total per month across all time
    const byMonth = await Expense.aggregate([
      { $match: { user: userId } },
      {
        $group: {
          _id: { $dateToString: { format: "%Y-%m", date: "$date" } },
          total: { $sum: "$amount" },
          count: { $sum: 1 },
        },
      },
      { $sort: { _id: 1 } },
    ]);

    res.json({
      month: monthParam,
      monthTotal: byCategory.reduce((sum, c) => sum + c.total, 0),
      byCategory: byCategory.map((c) => ({
        category: c._id,
        total: c.total,
        count: c.count,
      })),
      byMonth: byMonth.map((m) => ({
        month: m._id,
        total: m.total,
        count: m.count,
      })),
    });
  } catch (err) {
    console.error(err);
    res.status(500).json({ message: "Server error" });
  }
});

// PUT /api/expenses/:id  -> update one of my expenses
// If the category is changed, it becomes a manual choice.
router.put("/:id", async (req, res) => {
  try {
    if (!mongoose.isValidObjectId(req.params.id)) {
      return res.status(400).json({ message: "Invalid expense id" });
    }

    const existing = await Expense.findOne({
      _id: req.params.id,
      user: req.userId,
    });
    if (!existing) {
      return res.status(404).json({ message: "Expense not found" });
    }

    const { amount, description, category, date } = req.body;
    const updates = {};
    if (amount !== undefined) updates.amount = amount;
    if (description !== undefined) updates.description = description;
    if (date !== undefined) updates.date = date;

    if (category !== undefined) {
      const newCategory = typeof category === "string" ? category.trim() : "";
      if (newCategory === "") {
        return res.status(400).json({ message: "Category cannot be empty" });
      }
      updates.category = newCategory;

      // A different category means the user chose it, so it is now manual
      if (newCategory !== existing.category) {
        updates.categorySource = "manual";
        updates.categoryConfidence = null;
      }
    }

    const expense = await Expense.findOneAndUpdate(
      { _id: req.params.id, user: req.userId },
      updates,
      { new: true, runValidators: true }
    );

    if (!expense) {
      return res.status(404).json({ message: "Expense not found" });
    }

    res.json(expense);
  } catch (err) {
    console.error(err);
    if (err.name === "ValidationError") {
      return res.status(400).json({ message: err.message });
    }
    res.status(500).json({ message: "Server error" });
  }
});

// DELETE /api/expenses/:id  -> delete one of my expenses
router.delete("/:id", async (req, res) => {
  try {
    if (!mongoose.isValidObjectId(req.params.id)) {
      return res.status(400).json({ message: "Invalid expense id" });
    }

    const expense = await Expense.findOneAndDelete({
      _id: req.params.id,
      user: req.userId,
    });

    if (!expense) {
      return res.status(404).json({ message: "Expense not found" });
    }

    res.json({ message: "Expense deleted" });
  } catch (err) {
    console.error(err);
    res.status(500).json({ message: "Server error" });
  }
});

export default router;