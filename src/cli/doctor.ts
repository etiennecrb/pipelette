import { doctor } from "../doctor.ts";
import { command } from "./terminal.ts";

await command(() => doctor());
