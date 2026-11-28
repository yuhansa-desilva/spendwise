// Asks the Python ML service to suggest a category for a description.
// Returns null if the service is unavailable, so callers can fall back.
export async function categorize(description) {
  const baseUrl = process.env.ML_SERVICE_URL;
  if (!baseUrl) return null;

  try {
    const res = await fetch(`${baseUrl}/categorize`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ description }),
      signal: AbortSignal.timeout(3000), // give up after 3 seconds
    });

    if (!res.ok) return null;
    return await res.json();
  } catch (err) {
    console.error("ML service unavailable:", err.message);
    return null;
  }
}