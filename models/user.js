const mongoose = require("mongoose");

const userSchema = new mongoose.Schema({
    username: String,
    phone: String,
    password: String,
    userId: String,
});

module.exports = mongoose.model("User", userSchema);
