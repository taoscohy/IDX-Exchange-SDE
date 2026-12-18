import "dotenv/config";
import app from "./app.js";

const PORT = 5000;

app.listen(PORT, () => {
  console.info(`Server running on port ${PORT}`);
});
