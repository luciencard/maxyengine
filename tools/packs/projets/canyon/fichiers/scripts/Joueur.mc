when app run
turn physics [on v]
first person camera on [myself] eye height (0.75)
forever
    move forward ((axis [vertical v]) * (0.05))
    move sideways ((axis [horizontal v]) * (0.04))
    if <key (space v) pressed?> then
        jump with force (4)
    end
end
