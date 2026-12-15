"use client";

import dynamic from "next/dynamic";

// Keep the shared catch-all route from shipping every screen with the storefront.
// Split at a client boundary so Next can still render the selected screen on the server.
export const SignIn = dynamic(() => import("./shop-account").then(m => m.SignIn));
export const CustomerAccount = dynamic(() => import("./shop-account").then(m => m.CustomerAccount));
export const OrderDetail = dynamic(() => import("./shop-orders").then(m => m.OrderDetail));
export const BuyerOrders = dynamic(() => import("./shop-orders").then(m => m.BuyerOrders));
export const RequestForm = dynamic(() => import("./shop-requests").then(m => m.RequestForm));
export const RequestPage = dynamic(() => import("./shop-requests").then(m => m.RequestPage));
export const RequestsList = dynamic(() => import("./shop-requests").then(m => m.RequestsList));
export const ChatImport = dynamic(() => import("./shop-chat").then(m => m.ChatImport));
export const StaffShop = dynamic(() => import("./shop-staff").then(m => m.StaffShop));
export const Team = dynamic(() => import("./team").then(m => m.Team));
export const Builder = dynamic(() => import("./builder").then(m => m.Builder));
export const Preview = dynamic(() => import("./builder").then(m => m.Preview));
