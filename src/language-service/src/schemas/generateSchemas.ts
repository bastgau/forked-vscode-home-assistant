import { resolve } from "path";
import * as TJS from "typescript-json-schema";
import * as fs from "fs";
import * as path from "path";
import { PathToSchemaMapping } from "./schemaService";
import { exit } from "process";

const settings: TJS.PartialArgs = {
  required: true,
  noExtraProps: true,
};

const compilerOptions: TJS.CompilerOptions = {
  strictNullChecks: true,
};

const jsonPath = path.join(__dirname, "mappings.json");
const filecontents = fs.readFileSync(jsonPath, "utf-8");

const outputFolder = path.join(__dirname, "json");

if (!fs.existsSync(outputFolder)) {
  fs.mkdirSync(outputFolder);
}

if (fs.readdirSync(outputFolder).length > 0 && process.argv[2] === "--quick") {
  console.debug(
    "Skipping schema generation because there already schema files",
  );
} else {
  console.log("Generating schemas...");
  const pathToSchemaMappings: PathToSchemaMapping[] = JSON.parse(filecontents);
  pathToSchemaMappings.forEach((mapping) => {
    console.log(mapping.path);
    const tsFile = resolve(path.join(__dirname, mapping.tsFile));
    const program = TJS.getProgramFromFiles([tsFile], compilerOptions);
    const generator = TJS.buildGenerator(program, settings);
    if (generator === null) {
      console.error("Schema generation failed");
      exit(1);
    }

    // typescript-json-schema looks the type up by its name only. When several
    // files of the program declare a type with that name, the first one wins,
    // and the files imported by `tsFile` come before it: the schema of another
    // integration would silently be generated (e.g. the automation schema for
    // binary_sensor, because both declared a `File` type).
    // Files declaring the type, in the order typescript-json-schema reads them
    // (it ignores the default libraries, like lib.dom.d.ts).
    const declaringFiles = generator
      .getSymbols(mapping.fromType)
      .flatMap((symbol) => symbol.symbol.declarations ?? [])
      .map((declaration) => declaration.getSourceFile())
      .filter((sourceFile) => !sourceFile.hasNoDefaultLib)
      .map((sourceFile) => resolve(sourceFile.fileName));
    const ownDeclaringFiles = [...new Set(declaringFiles)].filter(
      (file) => !file.split(path.sep).includes("node_modules"),
    );
    if (
      declaringFiles[0] !== tsFile ||
      ownDeclaringFiles.length !== 1
    ) {
      console.error(
        `Type "${mapping.fromType}" of ${mapping.file} must be declared once, in ${mapping.tsFile}, ` +
          `but it is declared in: ${[...new Set(declaringFiles)].map((file) => path.relative(__dirname, file)).join(", ") || "no file"}. ` +
          "Give it a unique name.",
      );
      exit(1);
    }

    const schema = TJS.generateSchema(
      program,
      mapping.fromType,
      settings,
      undefined,
      generator,
    );
    if (schema === null) {
      console.error("Schema generation failed");
      exit(1);
    }
    fs.writeFileSync(
      path.join(outputFolder, mapping.file),
      JSON.stringify(schema),
    );
  });
}
