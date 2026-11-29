import axios from "axios";

export const API_URL = (
    import.meta.env.VITE_API_URL || "http://localhost:5000"
).replace(/\/$/, "");
const apiAddress = new URL(API_URL);
export const WEBSOCKET_URL = `${apiAddress.protocol === "https:" ? "wss:" : "ws:"}//${apiAddress.host}/ws`;

axios.defaults.baseURL = API_URL;
axios.defaults.withCredentials = true;

export default axios;
