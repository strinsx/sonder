# Google OAuth is the only sign-in method in v1

Sonder uses Google OAuth as its sole sign-in method; Apple Sign-In was removed from scope. The account model keeps an external provider identity so Apple can be added later without a data migration. We rejected email magic links (more auth infrastructure) and anonymous-first accounts (lower friction but requires merging anonymous data into a real account later).
