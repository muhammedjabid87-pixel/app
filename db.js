const mongoose = require("mongoose");

const connectDB = async () => {
    try {
        await mongoose.connect("mongodb+srv://Vercel-Admin-megumi:TJIFGl87PLRGBZEj@megumi.zbjobtv.mongodb.net/?retryWrites=true&w=majority", {

            writeConcern: { w: "majority" }

        });
        console.log("MongoDB connected 🌱");
    } catch (error) {
        console.error("MongoDB connection failed ❌", error);
        process.exit(1);
    }
};

module.exports = connectDB;
