const express = require('express');
const cors = require('cors');
const path = require('path');
const bodyParser = require('body-parser');
const db = require('./database');

const app = express();
const PORT = process.env.PORT || 3000;

// Middleware
app.use(cors());
app.use(bodyParser.json());
app.use(express.static(path.join(__dirname)));

// Serve HTML files
app.get('/', (req, res) => {
    res.sendFile(path.join(__dirname, 'index.html'));
});

app.get('/tasks.html', (req, res) => {
    res.sendFile(path.join(__dirname, 'tasks.html'));
});

app.get('/categories.html', (req, res) => {
    res.sendFile(path.join(__dirname, 'categories.html'));
});

app.get('/analytics.html', (req, res) => {
    res.sendFile(path.join(__dirname, 'analytics.html'));
});

app.get('/profile.html', (req, res) => {
    res.sendFile(path.join(__dirname, 'profile.html'));
});

// API Routes

// Dashboard data
app.get('/api/dashboard/:userId', async (req, res) => {
    try {
        const userId = req.params.userId;
        
        // Get task statistics
        const taskStats = await db.get(`
            SELECT 
                COUNT(*) as totalTasks,
                SUM(CASE WHEN status = 'Complete' THEN 1 ELSE 0 END) as completedTasks,
                SUM(CASE WHEN status = 'In Progress' THEN 1 ELSE 0 END) as inProgressTasks,
                SUM(CASE WHEN status = 'Todo' THEN 1 ELSE 0 END) as todoTasks
            FROM tasks 
            WHERE user_id = ?
        `, [userId]);

        // Get category count
        const categoryStats = await db.get(`
            SELECT COUNT(*) as totalCategories FROM categories WHERE user_id = ?
        `, [userId]);

        res.json({
            totalTasks: taskStats.totalTasks || 0,
            completedTasks: taskStats.completedTasks || 0,
            inProgressTasks: taskStats.inProgressTasks || 0,
            todoTasks: taskStats.todoTasks || 0,
            totalCategories: categoryStats.totalCategories || 0
        });
    } catch (error) {
        console.error('Dashboard error:', error);
        res.status(500).json({ 
            error: error.message,
            totalTasks: 0,
            completedTasks: 0,
            inProgressTasks: 0,
            todoTasks: 0,
            totalCategories: 0
        });
    }
});

// Tasks CRUD
app.get('/api/tasks/user/:userId', async (req, res) => {
    try {
        const tasks = await db.all(`
            SELECT t.*, c.name as category_name, c.color as category_color
            FROM tasks t
            LEFT JOIN categories c ON t.category_id = c.id
            WHERE t.user_id = ?
            ORDER BY t.created_at DESC
        `, [req.params.userId]);
        
        res.json(tasks || []);
    } catch (error) {
        console.error('Tasks error:', error);
        res.status(500).json({ error: error.message });
    }
});

app.get('/api/tasks/:id', async (req, res) => {
    try {
        const task = await db.get(`
            SELECT t.*, c.name as category_name, c.color as category_color
            FROM tasks t
            LEFT JOIN categories c ON t.category_id = c.id
            WHERE t.id = ?
        `, [req.params.id]);
        
        if (!task) {
            return res.status(404).json({ error: 'Task not found' });
        }
        
        res.json(task);
    } catch (error) {
        console.error('Task error:', error);
        res.status(500).json({ error: error.message });
    }
});

app.post('/api/tasks', async (req, res) => {
    try {
        const { task_name, description, status, priority, due_date, category_id, user_id } = req.body;
        
        if (!task_name) {
            return res.status(400).json({ error: 'Task name is required' });
        }

        const result = await db.run(`
            INSERT INTO tasks (task_name, description, status, priority, due_date, category_id, user_id)
            VALUES (?, ?, ?, ?, ?, ?, ?)
        `, [task_name, description || '', status || 'Todo', priority || 'Medium', due_date, category_id, user_id]);
        
        // Log activity
        await db.run(`
            INSERT INTO activities (user_id, activity_type, description, related_id)
            VALUES (?, 'task_created', ?, ?)
        `, [user_id, `Created task "${task_name}"`, result.id]);
        
        res.json({ id: result.id, message: 'Task created successfully' });
    } catch (error) {
        console.error('Create task error:', error);
        res.status(500).json({ error: error.message });
    }
});

app.put('/api/tasks/:id', async (req, res) => {
    try {
        const { task_name, description, status, priority, due_date, category_id, user_id } = req.body;
        
        await db.run(`
            UPDATE tasks 
            SET task_name = ?, description = ?, status = ?, priority = ?, due_date = ?, category_id = ?, updated_at = CURRENT_TIMESTAMP
            WHERE id = ?
        `, [task_name, description || '', status, priority, due_date, category_id, req.params.id]);
        
        // Log activity
        await db.run(`
            INSERT INTO activities (user_id, activity_type, description, related_id)
            VALUES (?, 'task_updated', ?, ?)
        `, [user_id, `Updated task "${task_name}"`, req.params.id]);
        
        res.json({ message: 'Task updated successfully' });
    } catch (error) {
        console.error('Update task error:', error);
        res.status(500).json({ error: error.message });
    }
});

app.delete('/api/tasks/:id', async (req, res) => {
    try {
        // Get task info before deleting for activity log
        const task = await db.get('SELECT task_name, user_id FROM tasks WHERE id = ?', [req.params.id]);
        
        await db.run('DELETE FROM tasks WHERE id = ?', [req.params.id]);
        
        // Log activity
        if (task) {
            await db.run(`
                INSERT INTO activities (user_id, activity_type, description, related_id)
                VALUES (?, 'task_deleted', ?, ?)
            `, [task.user_id, `Deleted task "${task.task_name}"`, req.params.id]);
        }
        
        res.json({ message: 'Task deleted successfully' });
    } catch (error) {
        console.error('Delete task error:', error);
        res.status(500).json({ error: error.message });
    }
});

// Categories CRUD
app.get('/api/categories/user/:userId', async (req, res) => {
    try {
        const categories = await db.all(`
            SELECT c.*, COUNT(t.id) as task_count
            FROM categories c
            LEFT JOIN tasks t ON c.id = t.category_id AND t.user_id = c.user_id
            WHERE c.user_id = ?
            GROUP BY c.id
            ORDER BY c.name
        `, [req.params.userId]);
        
        res.json(categories || []);
    } catch (error) {
        console.error('Categories error:', error);
        res.status(500).json({ error: error.message });
    }
});

app.get('/api/categories/:id', async (req, res) => {
    try {
        const category = await db.get('SELECT * FROM categories WHERE id = ?', [req.params.id]);
        
        if (!category) {
            return res.status(404).json({ error: 'Category not found' });
        }
        
        res.json(category);
    } catch (error) {
        console.error('Category error:', error);
        res.status(500).json({ error: error.message });
    }
});

app.post('/api/categories', async (req, res) => {
    try {
        const { name, color, description, user_id } = req.body;
        
        if (!name) {
            return res.status(400).json({ error: 'Category name is required' });
        }

        const result = await db.run(`
            INSERT INTO categories (name, color, description, user_id)
            VALUES (?, ?, ?, ?)
        `, [name, color || '#17a2b8', description || '', user_id]);
        
        // Log activity
        await db.run(`
            INSERT INTO activities (user_id, activity_type, description, related_id)
            VALUES (?, 'category_created', ?, ?)
        `, [user_id, `Created category "${name}"`, result.id]);
        
        res.json({ id: result.id, message: 'Category created successfully' });
    } catch (error) {
        console.error('Create category error:', error);
        res.status(500).json({ error: error.message });
    }
});

app.put('/api/categories/:id', async (req, res) => {
    try {
        const { name, color, description, user_id } = req.body;
        
        await db.run(`
            UPDATE categories 
            SET name = ?, color = ?, description = ?, updated_at = CURRENT_TIMESTAMP
            WHERE id = ?
        `, [name, color, description, req.params.id]);
        
        // Log activity
        await db.run(`
            INSERT INTO activities (user_id, activity_type, description, related_id)
            VALUES (?, 'category_updated', ?, ?)
        `, [user_id, `Updated category "${name}"`, req.params.id]);
        
        res.json({ message: 'Category updated successfully' });
    } catch (error) {
        console.error('Update category error:', error);
        res.status(500).json({ error: error.message });
    }
});

app.delete('/api/categories/:id', async (req, res) => {
    try {
        // Get category info before deleting for activity log
        const category = await db.get('SELECT name, user_id FROM categories WHERE id = ?', [req.params.id]);
        
        await db.run('DELETE FROM categories WHERE id = ?', [req.params.id]);
        
        // Log activity
        if (category) {
            await db.run(`
                INSERT INTO activities (user_id, activity_type, description, related_id)
                VALUES (?, 'category_deleted', ?, ?)
            `, [category.user_id, `Deleted category "${category.name}"`, req.params.id]);
        }
        
        res.json({ message: 'Category deleted successfully' });
    } catch (error) {
        console.error('Delete category error:', error);
        res.status(500).json({ error: error.message });
    }
});

// Analytics data
app.get('/api/analytics/user/:userId', async (req, res) => {
    try {
        const userId = req.params.userId;
        
        // Task status distribution
        const statusStats = await db.get(`
            SELECT 
                SUM(CASE WHEN status = 'Todo' THEN 1 ELSE 0 END) as todoCount,
                SUM(CASE WHEN status = 'In Progress' THEN 1 ELSE 0 END) as inProgressCount,
                SUM(CASE WHEN status = 'Complete' THEN 1 ELSE 0 END) as completedCount
            FROM tasks 
            WHERE user_id = ?
        `, [userId]);

        // Priority distribution
        const priorityStats = await db.get(`
            SELECT 
                SUM(CASE WHEN priority = 'High' THEN 1 ELSE 0 END) as highPriorityCount,
                SUM(CASE WHEN priority = 'Medium' THEN 1 ELSE 0 END) as mediumPriorityCount,
                SUM(CASE WHEN priority = 'Low' THEN 1 ELSE 0 END) as lowPriorityCount
            FROM tasks 
            WHERE user_id = ?
        `, [userId]);

        // Completion rate
        const totalTasks = (statusStats.todoCount || 0) + (statusStats.inProgressCount || 0) + (statusStats.completedCount || 0);
        const completionRate = totalTasks > 0 ? Math.round(((statusStats.completedCount || 0) / totalTasks) * 100) : 0;

        // Upcoming tasks (next 7 days)
        const upcomingTasks = await db.all(`
            SELECT task_name, due_date, priority
            FROM tasks
            WHERE user_id = ? AND due_date BETWEEN date('now') AND date('now', '+7 days')
            ORDER BY due_date ASC
            LIMIT 5
        `, [userId]);

        res.json({
            todoCount: statusStats.todoCount || 0,
            inProgressCount: statusStats.inProgressCount || 0,
            completedCount: statusStats.completedCount || 0,
            highPriorityCount: priorityStats.highPriorityCount || 0,
            mediumPriorityCount: priorityStats.mediumPriorityCount || 0,
            lowPriorityCount: priorityStats.lowPriorityCount || 0,
            completionRate,
            upcomingTasks: upcomingTasks || []
        });
    } catch (error) {
        console.error('Analytics error:', error);
        res.status(500).json({ error: error.message });
    }
});

// Reminders and notifications
app.get('/api/reminders/user/:userId', async (req, res) => {
    try {
        const userId = req.params.userId;
        
        // Get overdue tasks (due date passed and not completed)
        const overdueTasks = await db.all(`
            SELECT id, task_name, due_date, priority
            FROM tasks
            WHERE user_id = ? 
            AND due_date < date('now') 
            AND status != 'Complete'
            ORDER BY due_date ASC
        `, [userId]);

        // Get tasks due in next 3 days
        const dueSoonTasks = await db.all(`
            SELECT id, task_name, due_date, priority
            FROM tasks
            WHERE user_id = ? 
            AND due_date BETWEEN date('now') AND date('now', '+3 days')
            AND status != 'Complete'
            ORDER BY due_date ASC
        `, [userId]);

        res.json({
            overdueTasks: overdueTasks || [],
            dueSoonTasks: dueSoonTasks || []
        });
    } catch (error) {
        console.error('Reminders error:', error);
        res.status(500).json({ 
            error: error.message,
            overdueTasks: [],
            dueSoonTasks: []
        });
    }
});

// Task summary for dashboard
app.get('/api/tasks/summary/:userId', async (req, res) => {
    try {
        const userId = req.params.userId;
        
        // Get total tasks count
        const totalTasks = await db.get(`
            SELECT COUNT(*) as count FROM tasks WHERE user_id = ?
        `, [userId]);

        // Get completed tasks count
        const completedTasks = await db.get(`
            SELECT COUNT(*) as count FROM tasks WHERE user_id = ? AND status = 'Complete'
        `, [userId]);

        // Get overdue tasks count
        const overdueTasks = await db.get(`
            SELECT COUNT(*) as count FROM tasks 
            WHERE user_id = ? 
            AND due_date < date('now') 
            AND status != 'Complete'
        `, [userId]);

        // Get due soon tasks count
        const dueSoonTasks = await db.get(`
            SELECT COUNT(*) as count FROM tasks 
            WHERE user_id = ? 
            AND due_date BETWEEN date('now') AND date('now', '+3 days')
            AND status != 'Complete'
        `, [userId]);

        res.json({
            totalTasks: totalTasks.count || 0,
            completedTasks: completedTasks.count || 0,
            overdueTasks: overdueTasks.count || 0,
            dueSoonTasks: dueSoonTasks.count || 0
        });
    } catch (error) {
        console.error('Task summary error:', error);
        res.status(500).json({ 
            error: error.message,
            totalTasks: 0,
            completedTasks: 0,
            overdueTasks: 0,
            dueSoonTasks: 0
        });
    }
});

// Quick status update endpoint
app.put('/api/tasks/:id/status', async (req, res) => {
    try {
        const { status, user_id } = req.body;
        
        if (!status) {
            return res.status(400).json({ error: 'Status is required' });
        }

        // Get task info before updating for activity log
        const task = await db.get('SELECT task_name FROM tasks WHERE id = ?', [req.params.id]);
        
        await db.run(`
            UPDATE tasks 
            SET status = ?, updated_at = CURRENT_TIMESTAMP
            WHERE id = ?
        `, [status, req.params.id]);
        
        // Log activity
        if (task) {
            await db.run(`
                INSERT INTO activities (user_id, activity_type, description, related_id)
                VALUES (?, 'task_updated', ?, ?)
            `, [user_id, `Updated task "${task.task_name}" status to ${status}`, req.params.id]);
        }
        
        res.json({ message: 'Task status updated successfully' });
    } catch (error) {
        console.error('Quick status update error:', error);
        res.status(500).json({ error: error.message });
    }
});

// Filter tasks by status/priority
app.get('/api/tasks/filter/:userId', async (req, res) => {
    try {
        const userId = req.params.userId;
        const { status, priority, overdue, dueSoon } = req.query;
        
        let query = `
            SELECT t.*, c.name as category_name, c.color as category_color
            FROM tasks t
            LEFT JOIN categories c ON t.category_id = c.id
            WHERE t.user_id = ?
        `;
        
        const params = [userId];
        
        // Add filters based on query parameters
        if (status && status !== 'all') {
            query += ' AND t.status = ?';
            params.push(status);
        }
        
        if (priority && priority !== 'all') {
            query += ' AND t.priority = ?';
            params.push(priority);
        }
        
        if (overdue === 'true') {
            query += ' AND t.due_date < date("now") AND t.status != "Complete"';
        }
        
        if (dueSoon === 'true') {
            query += ' AND t.due_date BETWEEN date("now") AND date("now", "+3 days") AND t.status != "Complete"';
        }
        
        query += ' ORDER BY t.created_at DESC';
        
        const tasks = await db.all(query, params);
        res.json(tasks || []);
    } catch (error) {
        console.error('Filter tasks error:', error);
        res.status(500).json({ error: error.message });
    }
});

// User management
app.get('/api/users/:id', async (req, res) => {
    try {
        const user = await db.get('SELECT id, username, email, full_name, bio FROM users WHERE id = ?', [req.params.id]);
        
        if (!user) {
            return res.status(404).json({ error: 'User not found' });
        }
        
        res.json(user);
    } catch (error) {
        console.error('User error:', error);
        res.status(500).json({ error: error.message });
    }
});

app.put('/api/users/:id', async (req, res) => {
    try {
        const { full_name, email, bio } = req.body;
        
        await db.run(`
            UPDATE users 
            SET full_name = ?, email = ?, bio = ?, updated_at = CURRENT_TIMESTAMP
            WHERE id = ?
        `, [full_name, email, bio, req.params.id]);
        
        // Log activity
        await db.run(`
            INSERT INTO activities (user_id, activity_type, description, related_id)
            VALUES (?, 'user_updated', 'Updated profile information', ?)
        `, [req.params.id, req.params.id]);
        
        res.json({ message: 'User updated successfully' });
    } catch (error) {
        console.error('Update user error:', error);
        res.status(500).json({ error: error.message });
    }
});

app.put('/api/users/:id/settings', async (req, res) => {
    try {
        const { notification_preferences, theme_preference, items_per_page } = req.body;
        
        await db.run(`
            UPDATE users 
            SET notification_preferences = ?, theme_preference = ?, items_per_page = ?, updated_at = CURRENT_TIMESTAMP
            WHERE id = ?
        `, [JSON.stringify(notification_preferences), theme_preference, items_per_page, req.params.id]);
        
        res.json({ message: 'Settings updated successfully' });
    } catch (error) {
        console.error('Settings error:', error);
        res.status(500).json({ error: error.message });
    }
});

// Activities log
app.get('/api/activities/user/:userId', async (req, res) => {
    try {
        const activities = await db.all(`
            SELECT * FROM activities 
            WHERE user_id = ? 
            ORDER BY created_at DESC 
            LIMIT 50
        `, [req.params.userId]);
        
        res.json(activities || []);
    } catch (error) {
        console.error('Activities error:', error);
        res.status(500).json({ error: error.message });
    }
});

// Health check endpoint
app.get('/api/health', async (req, res) => {
    try {
        const users = await db.get("SELECT COUNT(*) as count FROM users");
        const tasks = await db.get("SELECT COUNT(*) as count FROM tasks");
        const categories = await db.get("SELECT COUNT(*) as count FROM categories");
        const activities = await db.get("SELECT COUNT(*) as count FROM activities");
        
        res.json({
            status: 'healthy',
            users: users.count,
            tasks: tasks.count,
            categories: categories.count,
            activities: activities.count
        });
    } catch (error) {
        res.status(500).json({ status: 'error', error: error.message });
    }
});

// Start server
app.listen(PORT, () => {
    console.log(`ToDoPro server running on http://localhost:${PORT}`);
    console.log('Database initialization in progress...');
});
