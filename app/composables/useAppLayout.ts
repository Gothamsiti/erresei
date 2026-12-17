// stato condiviso del layout (come negli altri progetti): mega-menu dell'header e sua entrata a fine intro
export const useAppLayout = () => {
    const menuOpen = useState<boolean>('menuOpen', () => false);
    const headerIn = useState<boolean>('headerIn', () => false);
    return { menuOpen, headerIn };
};
