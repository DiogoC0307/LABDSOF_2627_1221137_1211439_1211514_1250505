# Web

This project was generated using [Angular CLI](https://github.com/angular/angular-cli) version 21.2.26.

## Development server

To start a local development server, run:

```bash
ng serve
```

Once the server is running, open your browser and navigate to `http://localhost:4200/`. The application will automatically reload whenever you modify any of the source files.

## Code scaffolding

Angular CLI includes powerful code scaffolding tools. To generate a new component, run:

```bash
ng generate component component-name
```

For a complete list of available schematics (such as `components`, `directives`, or `pipes`), run:

```bash
ng generate --help
```

## Texts in two languages

The app is in Portuguese and in English (SCRUM-199, [ADR 0025](../../docs/adr/0025-show-the-app-in-portuguese-or-english-with-our-own-dictionaries.md)). To add a text:

1. Put it in the `texts.ts` of its feature, in English and in Portuguese, under the same name. What more than one page says is in `shared/texts.ts`. A text with a value is a function: `greeting: (name: string) => ...`.
2. In the component, `protected readonly t = SETTINGS;`. In the template, `{{ t().save }}`.
3. To keep a sentence in a signal, keep the function that writes it (`Text`), not the sentence: `error.set(() => SETTINGS().notSaved)`. A finished sentence would stay in the old language.
4. Dates: `dateFormat()` in `shared/dates.ts`. Sentences for what the API refuses: `shared/refusals.ts`, from the code.

The build fails, and names the text, when one of the languages does not have it. `npm run check:texts` finds texts written directly in a page.

In Portuguese: European, impersonal ("Guardar", "Não foi possível…"), and "tu" only where the person must be addressed.

## Building

To build the project run:

```bash
ng build
```

This will compile your project and store the build artifacts in the `dist/` directory. By default, the production build optimizes your application for performance and speed.

## Running unit tests

To execute unit tests with the [Vitest](https://vitest.dev/) test runner, use the following command:

```bash
ng test
```

## Running end-to-end tests

For end-to-end (e2e) testing, run:

```bash
ng e2e
```

Angular CLI does not come with an end-to-end testing framework by default. You can choose one that suits your needs.

## Additional Resources

For more information on using the Angular CLI, including detailed command references, visit the [Angular CLI Overview and Command Reference](https://angular.dev/tools/cli) page.
