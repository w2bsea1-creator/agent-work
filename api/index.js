import { createApp } from "../server/app.js";
import { getConfig } from "../server/config.js";

export default createApp(getConfig());
