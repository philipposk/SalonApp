import { initBotId } from "botid/client/core";

// A quiet check that a real browser sends the booking. The visitor sees and does nothing.
initBotId({ protect: [{ path: "/api/book", method: "POST" }] });
