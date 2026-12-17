// stato condiviso del layout (come negli altri progetti): per ora solo il mega-menu dell'header
export const useAppLayout = () => {
    const menuOpen = useState<boolean>('menuOpen', () => false);
    return { menuOpen };
};
