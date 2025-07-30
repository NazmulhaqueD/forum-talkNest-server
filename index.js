require('dotenv').config()
const express = require('express');
const cors = require('cors');
const { MongoClient, ServerApiVersion, ObjectId } = require('mongodb');
const admin = require('firebase-admin');
const stripe = require('stripe')(process.env.STRIPE_SECRET);


const app = express();
const port = process.env.PORT || 5000;

// middleware
app.use(cors());
app.use(express.json());




const uri = `mongodb+srv://${process.env.DB_USER}:${process.env.DB_PASS}@dbuser.9mw1e0i.mongodb.net/?retryWrites=true&w=majority&appName=dbUser`;

const client = new MongoClient(uri, {
    serverApi: {
        version: ServerApiVersion.v1,
        strict: true,
        deprecationErrors: true,
    }
});

// Firebase admin initialization
const serviceAccount = require('./firebaseAdmin.json');

admin.initializeApp({
    credential: admin.credential.cert(serviceAccount)
});

// Firebase auth middleware
function verifyFirebaseToken(req, res, next) {
    const authHeader = req.headers.authorization;
    if (!authHeader || !authHeader.startsWith('Bearer ')) {
        return res.status(401).send({ message: 'Unauthorized' });
    }
    const idToken = authHeader.split('Bearer ')[1];
    admin
        .auth()
        .verifyIdToken(idToken)
        .then((decodedToken) => {
            req.user = decodedToken;
            next();
        })
        .catch((error) => {
            res.status(401).send({ message: 'Unauthorized', error });
        });
}



// Node.js backend example

app.post('/create-payment-intent', async (req, res) => {
    const { amount } = req.body;
    const paymentIntent = await stripe.paymentIntents.create({
        amount,
        currency: 'usd',
    });
    res.send({ clientSecret: paymentIntent.client_secret });
});


async function run() {
    try {

        const database = client.db('talk-nest');
        const userCollections = database.collection('users');
        const postCollections = database.collection('posts');
        const commentCollections = database.collection('comments');
        const tagsCollection = database.collection('tags');
        const announcementCollection = database.collection('announcements');
        const paymentCollection = database.collection("Payment")

        // custom middleware


        app.post('/save-payment', async (req, res) => {
            const payment = req.body;
            const email = req.query.email;
            const result = await paymentCollection.insertOne(payment);
            const update = {
                $set: { isMember: true, badge: 'Gold' }
            }

            const updateUser = await userCollections.updateOne({ email: email }, update)
            res.send({ success: true });
        });

        app.get('/user', async (req, res) => {
            const email = req.query?.email;
            const query = { email: email }
            const result = await userCollections.findOne(query);
            res.send(result);
        });

        app.get('/posts/count', async (req, res) => {
            const email = req.query.email;
            const count = await postCollections.countDocuments({ authorEmail: email });
            res.send({ postCount: count });
        });
        // main functionality by search, filter, sort, etc
        app.get('/posts', async (req, res) => {
    const page = parseInt(req.query.page) || 1;
    const limit = parseInt(req.query.limit) || 5;
    const search = req.query.search || '';
    const tag = req.query.tag || '';

    const filter = {};

    if (search) {
        filter.$or = [
            { postTitle: { $regex: search, $options: 'i' } },
        ];
    }

    if (tag && tag !== 'popular') {
        filter.tag = tag;
    }

    let postsQuery = postCollections.find(filter);

    if (tag === 'popular') {
        postsQuery = postCollections.aggregate([
            { $addFields: { totalVote: { $subtract: ["$upVote", "$downVote"] } } },
            { $sort: { totalVote: -1} },
            { $skip: (page - 1) * limit },
            { $limit: limit }
        ]);

        const posts = await postsQuery.toArray();
        const total = await postCollections.countDocuments(filter);

        return res.send({
            total,
            currentPage: page,
            posts
        });
    }

    const posts = await postsQuery
        .sort({ date: -1 })
        .skip((page - 1) * limit)
        .limit(limit)
        .toArray();

    const total = await postCollections.countDocuments(filter);

    res.send({
        total,
        currentPage: page,
        posts
    });
});


        app.get('/posts/:id', async (req, res) => {
            const id = req.params.id;
            const query = { _id: new ObjectId(id) };

            const post = await postCollections.findOne(query);
            res.send(post);
        });

        // Upvote a post
        app.patch('/posts/:id/upvote', async (req, res) => {
            const postId = req.params.id;
            const result = await postCollections.updateOne(
                { _id: new ObjectId(postId) },
                { $inc: { upVote: 1 } }
            );
            res.send(result);
        });
        // specific users post get api
        app.get('/posts/user/:email', verifyFirebaseToken, async (req, res) => {
            const email = req.params.email;
            const posts = await postCollections.find({ authorEmail: email }).sort({ date: -1 }).toArray();
            res.send(posts);
        });

        // GET all comments for a specific post
        app.get('/comments/:postId', async (req, res) => {
            const postId = req.params.postId;

            const query = { postId: postId };
            const comments = await commentCollections.find(query).toArray();
            res.send(comments);
        });

        // GET /reportedComments?page=1&limit=10
        app.get('/reported-comments', async (req, res) => {
            try {
                const page = parseInt(req.query.page) || 1;
                const limit = parseInt(req.query.limit) || 10;
                const skip = (page - 1) * limit;

                const total = await commentCollections.countDocuments({ reported: true });
                const reportedComments = await commentCollections
                    .find({ reported: true })
                    .skip(skip)
                    .limit(limit)
                    .toArray();

                res.send({
                    count: total,
                    page,
                    limit,
                    reportedComments
                });
            } catch (error) {
                res.status(500).send({ message: 'Error fetching reported comments', error });
            }
        });
        // admin state management
        app.get('/admin-stats', verifyFirebaseToken, async (req, res) => {

            const postCount = await postCollections.estimatedDocumentCount();
            const commentCount = await commentCollections.estimatedDocumentCount();
            const userCount = await userCollections.estimatedDocumentCount();

            res.send({ postCount, commentCount, userCount });
        });
        // get tags endpoint
        app.get('/tags', async (req, res) => {
            const tags = await tagsCollection.find().toArray();
            res.send(tags);
        });
        // manage user endpoint
        app.get('/users', async (req, res) => {
            try {
                const page = parseInt(req.query.page) || 1;
                const limit = parseInt(req.query.limit) || 10;
                const search = req.query.search || '';

                const query = search
                    ? { name: { $regex: search, $options: 'i' } }
                    : {};

                const totalUsers = await userCollections.countDocuments(query);
                const users = await userCollections
                    .find(query)
                    .skip((page - 1) * limit)
                    .limit(limit)
                    .toArray();

                res.send({
                    users,
                    totalUsers,
                    currentPage: page,
                    totalPages: Math.ceil(totalUsers / limit),
                });
            } catch (error) {
                res.status(500).send({ message: 'Server Error', error });
            }
        });
        app.get('/announcements', async (req, res) => {
            try {
                const announcements = await announcementCollection.find().sort({ createdAt: -1 }).toArray();
                const count = await announcementCollection.countDocuments();
                res.send({ count, announcements });
            } catch (error) {
                console.error('Error fetching announcements:', error);
                res.status(500).send({ message: 'Failed to fetch announcements' });
            }
        });
        // GET /comments/count/:postId
        app.get('/comments/count/:postId', async (req, res) => {
            const postId = req.params.postId;
            const count = await commentCollections.countDocuments({ postId });
            res.send({ count });
        });









        // Downvote a post
        app.patch('/posts/:id/downvote', async (req, res) => {
            const postId = req.params.id;
            const result = await postCollections.updateOne(
                { _id: new ObjectId(postId) },
                { $inc: { downVote: 1 } }
            );
            res.send(result);
        });

        app.patch('/comments/report/:id', verifyFirebaseToken, async (req, res) => {
            const id = req.params.id;
            const { feedback } = req.body;

            const result = await commentCollections.updateOne(
                { _id: new ObjectId(id) },
                {
                    $set: {
                        reported: true,
                        feedback: feedback
                    }
                }
            );
            res.send(result);
        });

        // makeAdmin endpoint
        app.patch('/users/admin/:id', verifyFirebaseToken, async (req, res) => {
            const id = req.params.id;

            const filter = { _id: new ObjectId(id) };
            const updateDoc = {
                $set: { role: 'admin' }
            };

            const result = await userCollections.updateOne(filter, updateDoc);
            res.send(result);
        });

        // reportedComment resolve endpoint
        app.patch('/reported-comments/:id', async (req, res) => {
            const id = req.params.id;
            const { status } = req.body;
            try {
                const result = await commentCollections.updateOne(
                    { _id: new ObjectId(id) },
                    { $set: { status: status || 'resolved', reported: false } }
                );
                res.send(result);
            } catch (error) {
                res.status(500).send({ message: 'Failed to resolve comment report', error });
            }
        });


        app.post('/users', async (req, res) => {
            const newUser = req.body;
            const existingUser = await userCollections.findOne({ email: newUser?.email });
            console.log(newUser);

            if (!existingUser) {
                const result = await userCollections.insertOne(newUser);
                res.send(result)
            }
        })

        // user's posts insert api 
        app.post('/posts', async (req, res) => {
            const newPost = req.body;
            const result = await postCollections.insertOne(newPost);
            res.send(result);
        })

        // comment of post insert
        app.post('/posts/:id/comment', async (req, res) => {
            try {
                const postId = req.params.id;
                const { comment, userName, userImage, userEmail } = req.body;

                const commentData = {
                    postId: postId,
                    comment,
                    userName,
                    userImage,
                    userEmail,
                    createdAt: new Date()
                };

                const result = await commentCollections.insertOne(commentData);

                res.status(200).json({
                    message: "Comment added successfully",
                    insertedId: result.insertedId
                });

            } catch (error) {
                console.error("Error inserting comment:", error);
                res.status(500).json({ message: "Server error" });
            }
        });


        // add Tag endpoint
        app.post('/tags', async (req, res) => {
            const { name } = req.body;
            const result = await tagsCollection.insertOne({ name });
            res.send(result);
        });

        // POST: Add new announcement
        app.post('/announcements', async (req, res) => {
            const newAnnouncement = req.body;
            const result = await announcementCollection.insertOne(newAnnouncement);
            res.send(result);
        });

        // post delete api 
        app.delete('/posts/:id', async (req, res) => {
            const id = req.params.id;

            const result = await postCollections.deleteOne({ _id: new ObjectId(id) });
            res.send(result);
        });

        // reported comment deleted endpoint
        app.delete('/reported-comments/:id', verifyFirebaseToken, async (req, res) => {
            const id = req.params.id;
            try {
                const result = await commentCollections.deleteOne({ _id: new ObjectId(id) });
                res.send(result);
            } catch (error) {
                res.status(500).send({ message: 'Failed to delete comment', error });
            }
        });


        await client.db("admin").command({ ping: 1 });
        console.log("Pinged your deployment. You successfully connected to MongoDB!");
    } finally {

    }
}
run().catch(console.dir);


app.get('/', (req, res) => {
    console.log('connected');
    res.send('Forum')
})

app.listen(port, () => {
    console.log('Forum connected port of: ', port);
})
