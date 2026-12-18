import eslint from "@eslint/js";
import ts from "typescript-eslint";

export default ts.config(
 { ignores:["frontend/dist/**","frontend/src/vendor/**","frontend/src/generated/**"] },
 {files:["**/*.ts"],extends:[eslint.configs.recommended,...ts.configs.recommended],rules:{
 "@typescript-eslint/no-unused-vars":["error",{argsIgnorePattern:"^_",varsIgnorePattern:"^_"}],
 "no-undef":"off"
 }}
);
