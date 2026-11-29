import React, { createContext, useContext, useState, useEffect, useRef } from "react";
import axios from "axios";
import { useNavigate } from "react-router-dom";
import Loading from "../Component/Loading";
import { WEBSOCKET_URL } from "../api";

const AuthContext = createContext();

export const AuthProvider = ({ children }) => {
    const [user, setUser] = useState(null);
    const [initialLoading, setInitialLoading] = useState(true);
    const [lastRealtimeEvent, setLastRealtimeEvent] = useState(null);
    const navigate = useNavigate();
    const intervalRef = useRef(null);

    const publicPaths = ["/login", "/register", "/password-reset", "/verify-otp", "/reset-otp"];

    const fetchUser = async () => {
        try {
            const response = await axios.get("/api/auth/user-info", {
                withCredentials: true,
            });
            setUser(response.data.user);
        } catch (err) {
            if (err.response?.status === 401) {
                setUser(null);
                if (!publicPaths.includes(window.location.pathname)) {
                    navigate("/login");
                }
            } else {
                console.error("Failed to fetch user:", err.response?.data?.message || err.message);
            }
        } finally {
            setInitialLoading(false);
        }
    };

    const logout = async () => {
        try {
            await axios.post("/api/auth/logout", {}, { withCredentials: true });
        } catch (err) {
            console.error("Logout error:", err);
        }
        if (intervalRef.current) {
            clearInterval(intervalRef.current);
            intervalRef.current = null;
        }
        setUser(null);
        if (!publicPaths.includes(window.location.pathname)) {
            navigate("/login");
        }
    };

    const updateUser = (updatedData) => {
        setUser((prevUser) => ({ ...prevUser, ...updatedData }));
    };

    useEffect(() => {
        fetchUser();
        intervalRef.current = setInterval(fetchUser, 1000 * 60 * 5);
        return () => clearInterval(intervalRef.current);
    }, []);

    useEffect(() => {
        if (!user?.id) {
            setLastRealtimeEvent(null);
            return undefined;
        }

        let socket;
        let reconnectTimer;
        let reconnectDelay = 1000;
        let disposed = false;
        const connect = () => {
            if (disposed) return;
            socket = new WebSocket(WEBSOCKET_URL);
            socket.onopen = () => { reconnectDelay = 1000; };
            socket.onmessage = (message) => {
                try {
                    setLastRealtimeEvent({ ...JSON.parse(message.data), receivedAt: Date.now() });
                } catch (error) {
                    console.error("Could not parse real-time event:", error);
                }
            };
            socket.onclose = () => {
                if (disposed) return;
                reconnectTimer = window.setTimeout(connect, reconnectDelay);
                reconnectDelay = Math.min(reconnectDelay * 2, 30_000);
            };
            socket.onerror = () => socket.close();
        };
        connect();

        return () => {
            disposed = true;
            window.clearTimeout(reconnectTimer);
            socket?.close();
        };
    }, [user?.id]);

    if (initialLoading) return <Loading />;

    return (
        <AuthContext.Provider
            value={{
                user,
                fetchUser,
                logout,
                updateUser,
                initialLoading,
                lastRealtimeEvent,
            }}
        >
            {children}
        </AuthContext.Provider>
    );
};

export const useAuth = () => useContext(AuthContext);
export default AuthContext;
