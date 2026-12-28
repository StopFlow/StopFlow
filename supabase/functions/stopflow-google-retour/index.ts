import { runtime } from "../_shared/rc-google-runtime.ts";
import { callback } from "../_shared/rc-google-session.mjs";

Deno.serve((request) => callback(request, runtime));
