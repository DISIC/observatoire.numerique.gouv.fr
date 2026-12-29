import { PayloadAdmin } from '@/payload/payload-types';
import { useRouter } from 'next/router';
import React, { createContext, useContext, useEffect, useState } from 'react';

type AuthContext = {
	user: PayloadAdmin | null;
	setUser: (user: PayloadAdmin | null) => void;
	logout: () => void;
	refetchUser: () => Promise<void>;
};

// Le cookie de session est HttpOnly : ce témoin évite d'appeler /me pour les visiteurs anonymes
const SESSION_HINT_KEY = 'observatoire-admin-session';

const hasSessionHint = () => {
	try {
		return localStorage.getItem(SESSION_HINT_KEY) !== null;
	} catch {
		return false;
	}
};

const updateSessionHint = (isLogged: boolean) => {
	try {
		if (isLogged) localStorage.setItem(SESSION_HINT_KEY, '1');
		else localStorage.removeItem(SESSION_HINT_KEY);
	} catch {
		// Stockage indisponible : le lien d'administration n'apparaîtra pas sur le site public
	}
};

const Context = createContext({} as AuthContext);

export const AuthProvider: React.FC<{ children: React.ReactNode }> = ({
	children
}) => {
	const [user, setUser] = useState<PayloadAdmin | null>(null);

	const router = useRouter();

	const logout = async () => {
		await fetch(`/api/auth/removeCookie`, {
			method: 'POST'
		}).then(() => {
			updateSessionHint(false);
			setUser(null);
		});
	};

	const fetchMe = async () => {
		try {
			const result = await fetch(`/api/payload-admins/me`).then(req =>
				req.json()
			);

			const currentUser = result?.user ?? null;
			updateSessionHint(currentUser !== null);
			setUser(currentUser);
		} catch (e) {
			console.log('error : ', e);
		}
	};

	useEffect(() => {
		if (!router.pathname.startsWith('/administration') && !hasSessionHint())
			return;
		fetchMe();
	}, [router.pathname]);

	return (
		<Context.Provider
			value={{
				user,
				setUser,
				logout,
				refetchUser: fetchMe
			}}
		>
			{children}
		</Context.Provider>
	);
};

type UseAuth = () => AuthContext;

export const useAuth: UseAuth = () => useContext(Context);
