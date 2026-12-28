import { runtime } from "../_shared/rc-google-runtime.ts";
import { handle } from "../_shared/rc-google-session.mjs";

Deno.serve((request) => handle(request, runtime));
