const scopeFilter = (field, value) => ({
    OR: [
        { [field]: "all" },
        { [field]: null },
        ...(value ? [{ [field]: value }] : []),
    ],
});

export const getNoticeAudienceWhere = (user) => {
    if (user.role === "admin") return {};

    const departmentScope = scopeFilter("department", user.dept);
    if (user.role === "student") {
        return {
            OR: [
                { target: "all", ...departmentScope },
                {
                    target: "students",
                    AND: [
                        departmentScope,
                        scopeFilter("session", user.session),
                        scopeFilter("section", user.section),
                    ],
                },
            ],
        };
    }

    if (user.role === "teacher") {
        return {
            OR: [
                { target: "all", ...departmentScope },
                { target: "teachers", ...departmentScope },
                { target: "students", createdBy: user.id },
            ],
        };
    }
    return { id: { equals: "unreachable" } };
};

export const canReceiveNotice = (notice, user) => {
    if (user.role === "admin") return true;
    if (user.role === "teacher" && notice.target === "students" && notice.createdBy === user.id) {
        return true;
    }
    const matchesDepartment = !notice.department || notice.department === "all" ||
        (user.dept && notice.department === user.dept);
    if (!matchesDepartment) return false;
    if (notice.target === "all") return true;
    if (notice.target === "teachers") return user.role === "teacher";
    if (notice.target !== "students" || user.role !== "student") {
        return false;
    }
    return (!notice.session || notice.session === "all" || notice.session === user.session) &&
        (!notice.section || notice.section === "all" || notice.section === user.section);
};
