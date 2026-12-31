import { texts } from './language';

/** What more than one page says. */
export const COMMON = texts(
  {
    noNetwork: 'There is no network. Check it, then try again.',
    notAnswering: 'Escala is not answering. Try again in a moment.',
    tryAgain: 'Try again.',
    tryAgainButton: 'Try again',
    loading: 'Loading…',
    couldNotSave: 'Could not save. Try again.',
    couldNotSend: 'Could not send. Try again.',
    cancel: 'Cancel',
    close: 'Close',
    nextDay: ' (next day)',
    unknownMember: 'Unknown member',
  },
  {
    noNetwork: 'Não há rede. Verificar a ligação e tentar de novo.',
    notAnswering: 'A Escala não está a responder. Tentar de novo daqui a pouco.',
    tryAgain: 'Tentar de novo.',
    tryAgainButton: 'Tentar de novo',
    loading: 'A carregar…',
    couldNotSave: 'Não foi possível guardar. Tentar de novo.',
    couldNotSend: 'Não foi possível enviar. Tentar de novo.',
    cancel: 'Cancelar',
    close: 'Fechar',
    nextDay: ' (dia seguinte)',
    unknownMember: 'Membro desconhecido',
  },
);

/** The name of each page: its title in the tab, and its menu entry when it has one. */
export const PAGES = texts(
  {
    schedule: 'Schedule',
    members: 'Members',
    registerMember: 'Register member',
    editMember: 'Edit member',
    unavailability: "When I can't",
    extraHours: 'Extra hours',
    settings: 'Settings',
    signIn: 'Sign in',
  },
  {
    schedule: 'Escala',
    members: 'Membros',
    registerMember: 'Registar membro',
    editMember: 'Editar membro',
    unavailability: 'Quando não posso',
    extraHours: 'Horas extra',
    settings: 'Definições',
    signIn: 'Entrar',
  },
);

export type PageKey = keyof ReturnType<typeof PAGES>;

/** The shell: the bar at the top, the account menu and the sign-in screen. */
export const SHELL = texts(
  {
    newVersion: 'A new version of Escala is available.',
    reload: 'Reload',
    mainMenu: 'Main',
    yourAccount: 'Your account',
    yourAccountOf: (name: string, role: string) => `Your account: ${name}, ${role}`,
    language: 'Language',
    install: 'Install Escala',
    signOut: 'Sign out',
    motto: 'Your shifts, always up to date.',
    whoAreYou: 'Who are you?',
    simulated: 'Simulated sign-in, without a password. Every person here is invented.',
    peopleNotLoaded: 'Could not load the people.',
    notSignedIn: 'Could not sign in.',
    pageNotOpened: 'This page did not open',
    checkingNetwork: 'Checking the network…',
    reloadToOpen: 'Reload to open it. There may be a new version of Escala.',
  },
  {
    newVersion: 'Há uma nova versão da Escala.',
    reload: 'Recarregar',
    mainMenu: 'Principal',
    yourAccount: 'A tua conta',
    yourAccountOf: (name, role) => `A tua conta: ${name}, ${role}`,
    language: 'Idioma',
    install: 'Instalar a Escala',
    signOut: 'Terminar sessão',
    motto: 'Os teus turnos, sempre atualizados.',
    whoAreYou: 'Quem és?',
    simulated: 'Entrada simulada, sem palavra-passe. Todas as pessoas aqui são inventadas.',
    peopleNotLoaded: 'Não foi possível carregar as pessoas.',
    notSignedIn: 'Não foi possível entrar.',
    pageNotOpened: 'Esta página não abriu',
    checkingNetwork: 'A verificar a rede…',
    reloadToOpen: 'Recarregar para a abrir. Pode haver uma nova versão da Escala.',
  },
);
